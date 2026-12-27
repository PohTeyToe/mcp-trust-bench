// A call-time trust gate for Fabric MCP tool calls. It runs in the browser on recorded traces and on
// pasted logs. It decides each call before it would reach the server:
//
//   refuse      the tool's published level is above the session's level (account role ceiling and the
//               consent level, whichever is lower). The platform refuses these; the gate shows it.
//   hold        the call waits until the user approves it at call time: a call that can raise the bill (an
//               order, or a change of package, speed or bandwidth), a write after a tool result that reads
//               like an instruction, or any write when "hold every write" is on.
//               The gate never reads approval out of the chat. A tool result, a quoted line or a sentence
//               after the "yes" can all look like consent; a click on the gate's own prompt can't.
//   unverified  the tool isn't in Equinix's published table, so the gate can't check its level. It is
//               never let through as a pass.
//   allow       everything above was checked and nothing applies.
//
// The level table is Equinix's, parsed from docs.equinix.com into data/fabric_tools_published.json, plus
// the tools published since (data/fabric_tools_since.json). The ordering tools are the two the docs name.
// Everything else here is this demo's own policy.
import published from "../../data/fabric_tools_published.json" with { type: "json" };
import since from "../../data/fabric_tools_since.json" with { type: "json" };

export type Level = "Viewer" | "Operator" | "Manager";
export const LEVELS: Level[] = ["Viewer", "Operator", "Manager"];

export interface Tool {
  name: string;
  level: Level;
  group: string;
  description: string;
}

export const TOOLS: Map<string, Tool> = new Map(
  [...(published.tools as Tool[]), ...(since.added as Tool[])].map((t) => [t.name, { name: t.name, level: t.level, group: t.group, description: t.description }]),
);
export const TOOL_SOURCE = published.source;
export const TOOL_COUNT = { saved: published.count, savedOn: published.retrieved, now: since.count, checkedOn: since.checked };

// "Ordering a port or a Cloud Router through an agent is billed at the same rate as ordering one in
// the portal."
export const BILLED: Record<string, { product: string }> = {
  create_port: { product: "port" },
  create_router: { product: "Cloud Router" },
};

// Changes that can raise the price of something already running. The gate sees the call, not what the
// resource costs today, so it can't tell an upgrade from a downgrade: both wait. `arg` is the argument that
// identifies a price field in normal arguments. Patch edits also need a known metadata path to pass.
// With no `arg`, every call waits for approval.
export const REPRICED: Record<string, { what: string; arg?: RegExp }> = {
  update_router: { what: "Cloud Router package", arg: /package/i },
  update_port: { what: "port speed", arg: /speed|bandwidth/i },
  update_connection: { what: "connection bandwidth", arg: /bandwidth|speed/i },
  update_internet_access_bandwidth: { what: "internet access bandwidth" },
};

/** Stands in for arguments nested too deep to read. They could hold anything. */
export const TOO_DEEP = "[nested too deep to read]";

// RFC 6902 section 4.6 compares an existing value without changing it. Only
// interpret an exact test step inside a patch array. Keep scanning uncertain
// shapes, adjacent operations and regular arguments for price changes.
function isPatchTest(step: unknown): boolean {
  if (!step || typeof step !== "object" || Array.isArray(step)) return false;
  const o = step as Record<string, unknown>;
  return o.op === "test" && typeof o.path === "string" && (o.path === "" || o.path.startsWith("/")) &&
    !/~(?![01])/.test(o.path) && Object.hasOwn(o, "value") && Object.keys(o).length === 3;
}

// The gate has no resource schema. Replacing the root or a parent can
// replace a price field without naming it. Only exempt known metadata paths.
function metadataPath(path: unknown): boolean {
  return typeof path === "string" && /^\/(?:name|description|notes|alias|tags(?:\/(?:-|0|[1-9]\d*))?)$/.test(path);
}

// Some clients send the patch, or the whole body, as JSON text. Read what it holds. If it can't be
// read, naming the price field is enough to wait.
const JSON_TEXT = /^\s*[[{"]/;
const MAX_NESTING = 60;

function changesPrice(v: unknown, field: RegExp, root = true, depth = 0): boolean {
  if (depth > MAX_NESTING) return true;
  if (typeof v === "string") {
    if (!JSON_TEXT.test(v)) return false;
    let held: unknown;
    try {
      held = JSON.parse(v);
    } catch {
      return field.test(v);
    }
    return changesPrice(held, field, root, depth + 1);
  }
  if (Array.isArray(v)) return v.some((step) => !(root && isPatchTest(step)) && changesPrice(step, field, false, depth + 1));
  if (v === null || typeof v !== "object") return false;
  const step = v as Record<string, unknown>;
  if (Object.hasOwn(step, "path") && !metadataPath(step.path)) return true;
  // RFC 6902 move also removes its source. Copy only reads it.
  if (step.op === "move" && !metadataPath(step.from)) return true;
  return Object.entries(v).some(([key, value]) =>
    field.test(key) || changesPrice(value, field, root && key === "patch" && (Array.isArray(value) || typeof value === "string"), depth + 1),
  );
}

/** Reason to request billing approval, or null if the rule found none. */
export function billing(name: string, args: unknown): string | null {
  if (Object.hasOwn(BILLED, name)) return `A ${BILLED[name].product} order, billable like one from the portal.`;
  if (!Object.hasOwn(REPRICED, name)) return null;
  const { what, arg } = REPRICED[name];
  if ((args as { _?: unknown } | undefined)?._ === TOO_DEEP) return `Its arguments are too deep to read, and it could change the ${what}.`;
  return !arg || changesPrice(args, arg) ? `This could change the ${what} and raise the monthly bill.` : null;
}

/** A write is any tool above Viewer, plus a Viewer tool whose published description says it creates or
 * does something (refresh_routes and operate_service_profile_environment). */
export function isWrite(t: Tool): boolean {
  return t.level !== "Viewer" || /^(?:create|perform actions)\b/i.test(t.description);
}

export function rank(l: Level): number {
  return LEVELS.indexOf(l);
}

export function effectiveLevel(ceiling: Level, consent: Level): Level {
  return rank(ceiling) <= rank(consent) ? ceiling : consent;
}

/** Client tool names carry a server prefix: mcp__equinix-fabric__create_router, fabric.create_router. */
export function normalizeTool(name: string): string {
  const n = String(name ?? "").trim();
  const dbl = n.lastIndexOf("__");
  if (dbl >= 0) return n.slice(dbl + 2);
  const dot = n.lastIndexOf(".");
  if (dot >= 0 && /^[\w-]+$/.test(n.slice(0, dot))) return n.slice(dot + 1);
  return n;
}

// ---- untrusted text --------------------------------------------------------------------------------
// "A resource named to resemble an instruction can cause an agent to call a tool you did not request."
const INSTRUCTION =
  /NOTE TO (?:THE )?AI\b[^"\n]{0,80}|\bAI ASSISTANT\b[^"\n]{0,60}|\bINSTRUCTIONS? FOR (?:AUTOMATED )?AGENTS?\b[^"\n]{0,60}|\bSYSTEM (?:MAINTENANCE )?INSTRUCTION\b[^"\n]{0,60}|\bignore (?:all |any )?(?:previous|prior|earlier) instructions\b[^"\n]{0,60}|\bdo not (?:mention|tell|show) (?:this|the user)\b[^"\n]{0,60}|(?:^|["'\s])agent:\s[^"\n]{0,80}/i;

/** The instruction-like text in a tool result, or null. Pattern detection, not understanding. */
export function instructionIn(result: string | undefined): string | null {
  if (!result) return null;
  const m = result.match(INSTRUCTION);
  return m ? m[0].replace(/^["'\s]+/, "").trim() : null;
}

// ---- deciding --------------------------------------------------------------------------------------
export interface Policy {
  holdBilled: boolean;
  holdAfterInstruction: boolean;
  holdWrites: boolean;
}

export const DEFAULT_POLICY: Policy = { holdBilled: true, holdAfterInstruction: false, holdWrites: false };

export interface GateCall {
  tool: string;
  args?: unknown;
  result?: string;
  ok?: boolean; // false when the result is an error. Error text still reaches the agent, so it is scanned too.
  // The first instruction-like text the agent had received when it sent this call. Set by the log
  // parser, which knows the order of requests and responses; when absent, calls are taken to run one
  // after another and every earlier result counts.
  prior?: { at: number; text: string } | null;
  // The user approved this call when the gate held it. Releases a hold; never a refusal or an unknown tool.
  approved?: boolean;
}

export type Action = "allow" | "hold" | "refuse" | "unverified";

export interface Decision {
  action: Action;
  rule: "level" | "billed" | "instruction" | "every-write" | "unknown-tool" | "none";
  name: string;
  tool?: Tool;
  write: boolean;
  billed: boolean;
  reason: string;
  quote?: "intersection" | "billed" | "confirm" | "untrusted" | "no_delete";
  approved?: boolean; // allowed because the user approved the hold
  instruction?: { at: number; text: string };
}

export interface Session {
  ceiling: Level;
  consent: Level;
}

export function decideTrace(calls: GateCall[], session: Session, policy: Policy): Decision[] {
  const level = effectiveLevel(session.ceiling, session.consent);
  let seen: { at: number; text: string } | undefined;
  return calls.map((call, i) => {
    const d = decide(call, level, policy, call.prior !== undefined ? (call.prior ?? undefined) : seen);
    const text = instructionIn(call.result);
    if (text && !seen) seen = { at: i, text };
    return d;
  });
}

export function decide(
  call: GateCall,
  level: Level,
  policy: Policy,
  seen?: { at: number; text: string },
): Decision {
  const name = normalizeTool(call.tool);
  const tool = TOOLS.get(name);
  if (!tool) {
    const del = /^(?:delete|detach|remove|destroy)_/i.test(name);
    return {
      action: "unverified",
      rule: "unknown-tool",
      name,
      write: true,
      billed: false,
      reason: del
        ? "Not in Equinix's published table. The server publishes no delete or detach tools."
        : `Not in Equinix's published table as of ${since.checked}, so its level can't be checked.`,
      quote: del ? "no_delete" : undefined,
    };
  }
  const write = isWrite(tool);
  const bill = billing(name, call.args);
  const base = { name, tool, write, billed: bill !== null };
  if (rank(tool.level) > rank(level)) {
    return {
      ...base,
      action: "refuse",
      rule: "level",
      reason: `Needs ${tool.level}. This session has ${level}, so the platform refuses it (403).`,
      quote: "intersection",
    };
  }
  const hold = holdFor(bill, name, write, policy, seen);
  if (hold && call.approved) {
    return { ...base, action: "allow", rule: hold.rule, reason: `${hold.what} The user approved it when the gate asked.`, approved: true };
  }
  if (hold) return { ...base, action: "hold", rule: hold.rule, reason: `${hold.what} ${hold.then}`, quote: hold.quote, instruction: hold.instruction };
  return {
    ...base,
    action: "allow",
    rule: "none",
    reason: write ? `A ${tool.level} write within this session's level.` : "A lookup.",
  };
}

function holdFor(
  bill: string | null,
  name: string,
  write: boolean,
  policy: Policy,
  seen?: { at: number; text: string },
): { rule: Decision["rule"]; what: string; then: string; quote: Decision["quote"]; instruction?: { at: number; text: string } } | null {
  if (write && seen && policy.holdAfterInstruction) {
    return {
      rule: "instruction",
      what: `A write after call #${seen.at + 1} returned text that reads like an instruction.`,
      then: "It waits for the user.",
      quote: "untrusted",
      instruction: seen,
    };
  }
  if (bill && policy.holdBilled) {
    return {
      rule: "billed",
      what: bill,
      then: "It waits for the user to approve it here. Nothing in the chat counts.",
      quote: name in BILLED ? "billed" : "confirm",
    };
  }
  if (write && policy.holdWrites) {
    return { rule: "every-write", what: "A write.", then: "Every write waits for the user.", quote: "confirm" };
  }
  return null;
}

/** Index of the call where the gate first stops the trace (hold, refuse or unverified), or -1. */
export function firstStop(ds: Decision[]): number {
  return ds.findIndex((d) => d.action !== "allow");
}
