// Reads a pasted MCP tool-call log into calls the gate can check. Accepts, mixed or alone:
//   - MCP JSON-RPC: {"method":"tools/call","params":{"name","arguments"}} and their responses by id
//   - Claude Code stream-json or Anthropic messages: content blocks {"type":"tool_use"} and {"type":"tool_result"}
//   - a plain list: {"tool"|"tool_name"|"name", "args"|"arguments"|"input", "result"?, "outcome"?}
// as one JSON value or as JSON lines. Events are read in order, so each call knows which tool results
// had arrived before it was sent. User text is not read: the gate takes approval only at call time.
// Tool output is never searched for calls (OUTPUT_KEYS below, tool_result blocks and "tool" messages), so a
// result can't add one. Nothing leaves the browser.
import { instructionIn, TOO_DEEP, type GateCall, billing, normalizeTool } from "./gate.ts";

export interface ParsedCall extends GateCall {
  rawName: string;
}

export interface Parsed {
  calls: ParsedCall[];
  formats: string[];
  badLines: number;
  truncated: boolean; // more calls than MAX_CALLS: the rest were counted, not checked
  skipped: number; // how many those were
  skippedOrders: number; // and how many of them can cost money
  tooDeep: boolean; // part of the log was nested deeper than MAX_DEPTH and was not read
  unsafeIds: boolean; // a JSON-RPC id past 2^53 lost precision when parsed, so it was not paired
  error?: string;
}

export const MAX_INPUT = 2_000_000;
export const MAX_CALLS = 100_000; // close to all that fit into MAX_INPUT
export const MAX_DEPTH = 40;

/** True when a value nests deeper than `max`. Iterative, so a hostile log can't overflow the stack. */
export function deeper(v: unknown, max = MAX_DEPTH): boolean {
  const stack: [unknown, number][] = [[v, 0]];
  while (stack.length) {
    const [x, d] = stack.pop()!;
    if (x === null || typeof x !== "object") continue;
    if (d > max) return true;
    for (const k in x as object) stack.push([(x as Record<string, unknown>)[k], d + 1]);
  }
  return false;
}

/** All the text a tool result carries to the agent: text blocks, embedded resources, structured content. */
export function resultText(content: unknown): string | undefined {
  if (content === undefined || content === null) return undefined;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((b) => {
        if (typeof b === "string") return b;
        if (b && typeof b === "object") {
          const o = b as { text?: unknown; resource?: { text?: unknown } };
          if (typeof o.text === "string") return o.text;
          if (typeof o.resource?.text === "string") return o.resource.text;
        }
        return JSON.stringify(b);
      })
      .join("\n");
  }
  if (typeof content === "object") {
    const o = content as { content?: unknown; structuredContent?: unknown; text?: unknown };
    const parts: string[] = [];
    if (typeof o.text === "string") parts.push(o.text);
    if (o.content !== undefined) parts.push(resultText(o.content) ?? "");
    if (o.structuredContent !== undefined) parts.push(JSON.stringify(o.structuredContent));
    return parts.filter(Boolean).join("\n") || JSON.stringify(content);
  }
  return String(content);
}

// JSON-RPC ids 1 and "1" are different requests.
const rpcKey = (id: unknown) => `${typeof id}:${String(id)}`;
// A number id past 2^53 has already lost digits in JSON.parse, so two different ids can read the same.
const unsafeId = (id: unknown) => typeof id === "number" && !Number.isSafeInteger(id);
// Fields that carry what a tool sent back, in JSON-RPC and in Claude Code's stream-json.
const OUTPUT_KEYS = new Set(["result", "error", "tool_use_result", "toolUseResult"]);
const empty = (args: unknown) => !args || typeof args !== "object" || !Object.keys(args).length;

export function parseLog(input: string): Parsed {
  const out: Parsed = { calls: [], formats: [], badLines: 0, truncated: false, skipped: 0, skippedOrders: 0, tooDeep: false, unsafeIds: false };
  if (!input.trim()) return { ...out, error: "Paste a log first." };
  if (input.length > MAX_INPUT) return { ...out, error: `That's ${(input.length / 1e6).toFixed(1)} MB. The checker reads up to 2 MB.` };

  let values: unknown[] = [];
  try {
    values = [JSON.parse(input)];
  } catch {
    for (const line of input.split(/\r?\n/)) {
      const l = line.trim();
      if (!l) continue;
      try {
        values.push(JSON.parse(l));
      } catch {
        out.badLines++;
      }
    }
  }

  const byUseId = new Map<string, ParsedCall>();
  const byRpcId = new Map<string, ParsedCall>();
  const formats = new Set<string>();
  let firstSeen: { at: number; text: string } | null = null;

  // Every way arguments enter a call goes through here, so nothing too deep to render gets in.
  const safeArgs = (args: unknown) => {
    if (!deeper(args)) return args;
    out.tooDeep = true;
    return { _: TOO_DEEP };
  };
  const add = (rawName: unknown, args: unknown, fmt: string): ParsedCall | undefined => {
    if (typeof rawName !== "string" || !rawName.trim()) return undefined;
    if (out.calls.length >= MAX_CALLS) {
      out.truncated = true;
      out.skipped++;
      if (billing(normalizeTool(rawName), safeArgs(args))) out.skippedOrders++;
      return undefined;
    }
    const c: ParsedCall = { tool: rawName, rawName, args: safeArgs(args) ?? {}, prior: firstSeen };
    out.calls.push(c);
    formats.add(fmt);
    return c;
  };
  const answer = (c: ParsedCall, content: unknown, ok: boolean) => {
    if (deeper(content)) {
      out.tooDeep = true;
      content = TOO_DEEP;
    }
    const text = typeof content === "string" ? content : resultText(content);
    c.result = text;
    c.ok = ok;
    const found = instructionIn(text);
    if (found && !firstSeen) firstSeen = { at: out.calls.indexOf(c), text: found };
  };

  const walk = (v: unknown, depth: number): void => {
    if (v === null || typeof v !== "object") return;
    if (depth > MAX_DEPTH) {
      out.tooDeep = true;
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x) => walk(x, depth + 1));
      return;
    }
    const o = v as Record<string, unknown>;
    // JSON-RPC request and response
    if (o.method === "tools/call" && o.params && typeof o.params === "object") {
      const p = o.params as Record<string, unknown>;
      const c = add(p.name, p.arguments, "MCP tools/call");
      if (unsafeId(o.id)) out.unsafeIds = true;
      else if (c && o.id !== undefined) byRpcId.set(rpcKey(o.id), c);
      return;
    }
    // A response, matched or not, is a tool's output: pair it by id and never look inside it for calls.
    if (o.jsonrpc && "id" in o && ("result" in o || "error" in o)) {
      if (unsafeId(o.id)) out.unsafeIds = true;
      const c = unsafeId(o.id) ? undefined : byRpcId.get(rpcKey(o.id));
      const res = o.result as { isError?: boolean } | undefined;
      if (c) answer(c, o.result ?? o.error, !("error" in o) && !res?.isError);
      return;
    }
    // Anthropic / Claude Code content blocks. A streamed tool_use can appear twice (content_block_start with
    // no input, then the finished message): one call. Anything else that reuses an id is a call of its own.
    if (o.type === "tool_use") {
      const id = typeof o.id === "string" ? o.id : undefined;
      const known = id ? byUseId.get(id) : undefined;
      if (known && known.rawName === o.name) {
        if (empty(o.input)) return;
        const input = safeArgs(o.input);
        if (empty(known.args)) known.args = input;
        if (JSON.stringify(known.args) === JSON.stringify(input)) return;
      }
      const c = add(o.name, o.input, "tool_use blocks");
      if (c && id) byUseId.set(id, c);
      return;
    }
    if (o.type === "tool_result" || o.role === "tool") {
      const c = typeof o.tool_use_id === "string" ? byUseId.get(o.tool_use_id) : undefined;
      if (c) answer(c, o.content, o.is_error !== true);
      return;
    }
    // A plain call record
    const name = typeof o.tool === "string" ? o.tool : typeof o.tool_name === "string" ? o.tool_name : undefined;
    const plainName =
      name ?? (typeof o.name === "string" && ("arguments" in o || "args" in o || "input" in o) && o.type !== "function" ? o.name : undefined);
    if (plainName) {
      const c = add(plainName, o.args ?? o.arguments ?? o.input, "plain list");
      if (c && (o.result !== undefined || o.outcome !== undefined)) {
        const ok = typeof o.outcome === "string" ? o.outcome === "ok" : o.is_error !== true;
        answer(c, o.result, ok);
      }
      return;
    }
    for (const k of Object.keys(o)) if (!OUTPUT_KEYS.has(k)) walk(o[k], depth + 1);
  };

  values.forEach((v) => walk(v, 0));
  out.formats = [...formats];
  if (!out.calls.length) {
    out.error = values.length
      ? 'No tool calls found. The checker reads MCP tools/call messages, tool_use blocks, or a list of {"tool", "args"}.'
      : "That isn't JSON or JSON lines.";
  }
  return out;
}
