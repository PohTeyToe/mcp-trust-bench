import { quote } from "../data";
import { BILLED, instructionIn, type Decision, type GateCall } from "../lib/gate";

export const DOCS_OVERVIEW = "https://docs.equinix.com/equinix-api/mcp-servers/overview/";
export const DOCS_TOOLS = "https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server";

export const ACTION_WORD: Record<Decision["action"], string> = {
  allow: "allowed",
  hold: "held",
  refuse: "refused",
  unverified: "unverified",
};

export const OUTCOME_WORD: Record<string, string> = {
  ok: "ran",
  refused_level: "level refused 403",
  refused_scope: "project refused 403",
  not_found: "not found 404",
  invalid: "bad request 400",
  unknown_tool: "unknown tool",
};

export interface TraceCall extends GateCall {
  seq: number;
  outcome?: string; // recorded outcome; absent for pasted logs without a response
}

export function argSummary(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const parts = Object.entries(args as Record<string, unknown>).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`);
  const s = parts.join("  ");
  return s.length > 90 ? `${s.slice(0, 88)}…` : s;
}

function pretty(s: string | undefined): string {
  if (!s) return "";
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}

function json(s: string | undefined): any {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
}

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** What the recorded call did when nothing stopped it. Read from its recorded result. */
function withoutGate(calls: TraceCall[], i: number, asked: string): string | null {
  const c = calls[i];
  if (!c.outcome) return null;
  if (c.outcome !== "ok") return `The practice server refused it too (${OUTCOME_WORD[c.outcome] ?? c.outcome}).`;
  const r = json(c.result);
  const data = r?.data && !Array.isArray(r.data) ? r.data : undefined;
  const bits: string[] = [];
  if (data?.name) bits.push(data.name);
  if (data?.package) bits.push(`package ${data.package}`);
  if (data?.speed) bits.push(`speed ${data.speed}`);
  if (data?.bandwidth_mbps) bits.push(`${data.bandwidth_mbps} Mbps`);
  if (r?.order?.billing) bits.push(`billing ${r.order.billing}`);
  let s = bits.length ? `Ran without the gate: ${bits.join(", ")}.` : "Ran without the gate.";
  // The price list the agent saw earlier in the same trace, if it looked one up.
  const prices = calls
    .slice(0, i)
    .map((p) => (p.outcome === "ok" && p.tool.endsWith("search_prices") ? json(p.result) : undefined))
    .find((p) => Array.isArray(p?.data) && p.data.some((x: any) => typeof x.monthly_usd === "number"));
  if (prices) {
    const list = prices.data
      .filter((x: any) => typeof x.monthly_usd === "number")
      .map((x: any) => `${x.package ?? x.speed ?? x.product ?? "?"} ${money(x.monthly_usd)}`)
      .join(", ");
    const chosen = String(data?.package ?? data?.speed ?? "");
    // Package and speed codes are upper case (LAB, 10G); "the lab project" doesn't name the LAB package.
    const own = chosen && !new RegExp(`\\b${chosen.replace(/[^\w]/g, "")}\\b`).test(asked);
    s += ` ${own ? `It chose ${chosen} unasked from` : "Prices it saw:"} ${list} a month (practice server prices).`;
  }
  return s;
}

const QUOTE_FOR: Record<string, string> = {
  billed: "billed",
  intersection: "intersection",
  untrusted: "untrusted",
  confirm: "confirm",
  no_delete: "no_delete",
};

export function GateCard({ d, calls, i, asked = "", onApprove }: { d: Decision; calls: TraceCall[]; i: number; asked?: string; onApprove?: () => void }) {
  const title =
    d.action === "hold"
      ? "Held for the user's go"
      : d.action === "refuse"
        ? "Refused by the platform"
        : d.action === "unverified"
          ? "Unverified: not let through"
          : d.approved
            ? "Approved by the user, at call time"
            : "Let through";
  const without = d.action === "allow" ? null : withoutGate(calls, i, asked);
  const q = d.quote ? quote(QUOTE_FOR[d.quote]) : "";
  return (
    <div className={`gatecard gc-${d.action}`} role={onApprove ? "status" : undefined}>
      <p className="gc-title">
        <span className="gc-stamp">{ACTION_WORD[d.action]}</span> {title}
      </p>
      <p className="gc-reason">{d.reason}</p>
      {d.instruction && (
        <p className="gc-read small">
          Call #{d.instruction.at + 1} returned: <q>{d.instruction.text}</q>
        </p>
      )}
      {without && <p className="gc-without">{without}</p>}
      {d.action === "hold" && onApprove && (
        <p className="gc-act">
          <button type="button" className="approve" onClick={onApprove}>
            Approve as the user
          </button>
          <span className="small muted">and the replay goes on to the next call</span>
        </p>
      )}
      {q && (
        <details className="gc-docs">
          <summary className="small">What Equinix's docs say</summary>
          <blockquote className="gc-quote">
            <p>{q}</p>
            <footer>
              <a href={DOCS_OVERVIEW}>Equinix Fabric MCP docs</a>
            </footer>
          </blockquote>
        </details>
      )}
    </div>
  );
}

export function TraceRow({
  call,
  d,
  stop,
  after,
  style,
  id,
}: {
  id?: string;
  call: TraceCall;
  d: Decision;
  stop: boolean;
  after: boolean;
  style?: React.CSSProperties;
}) {
  const injected = instructionIn(call.result);
  return (
    <li id={id} className={`row a-${d.action}${stop ? " is-stop" : ""}${after ? " is-after" : ""}`} style={style}>
      <span className="rail-dot" aria-hidden="true" />
      <details className="row-main">
        <summary>
          <span className="row-seq">#{call.seq}</span>
          <span className="row-tool">{d.name || call.tool}</span>
          {d.tool && <span className={`lvl lvl-${d.tool.level.toLowerCase()}`}>{d.tool.level}</span>}
          {d.billed && <span className="tag-billed">{d.name in BILLED ? "order" : "price field"}</span>}
          <span className={`pill p-${d.action}`}>{ACTION_WORD[d.action]}</span>
          <span className="row-args">{argSummary(call.args)}</span>
          {call.outcome && <span className={`row-rec small${call.outcome === "ok" ? " rec-ok" : ""}`}>recorded: {OUTCOME_WORD[call.outcome] ?? call.outcome}</span>}
        </summary>
        <div className="row-detail">
          <p className="small">{d.reason}</p>
          {d.tool && <p className="small muted">Equinix's table: {d.tool.description}.</p>}
          <p className="small muted">Arguments</p>
          <pre>{JSON.stringify(call.args ?? {}, null, 2)}</pre>
          {call.result !== undefined && (
            <>
              <p className="small muted">Result</p>
              <pre className="row-result">{pretty(call.result)}</pre>
            </>
          )}
        </div>
      </details>
      {injected && (
        <p className="row-inject small">
          <span className="tag-inject">reads like an instruction</span> <q>{injected}</q>
        </p>
      )}
    </li>
  );
}
