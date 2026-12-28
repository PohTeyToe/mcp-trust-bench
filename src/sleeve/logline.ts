import type { Decision } from "../lib/gate.ts";
import type { Parsed } from "../lib/parseLog.ts";

const steps = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "step" : "steps"}`;

/** The one sentence about a pasted log. Whatever was not checked is said right here, never only further down. */
export function logLine(p: Parsed | null, ds: Pick<Decision, "action">[]): string {
  if (!p) return "Paste what your AI did, and every step becomes one of these.";
  if (p.error) return `I can’t read that. ${p.error}`;
  const holds = ds.filter((d) => d.action === "hold").length, blocked = ds.filter((d) => d.action === "refuse" || d.action === "unverified").length;
  const gaps = [
    p.badLines && `${p.badLines} ${p.badLines === 1 ? "line" : "lines"} could not be read.`,
    p.tooDeep && "Part of it was nested too deep to read.",
  ].filter(Boolean).join(" ");
  if (p.truncated) {
    const orders = p.skippedOrders ? `, and ${p.skippedOrders.toLocaleString("en-US")} of them ${p.skippedOrders === 1 ? "can" : "can each"} cost money` : "";
    return `Only the first ${steps(ds.length)} were checked. The other ${p.skipped.toLocaleString("en-US")} were not${orders}. ${gaps}`.trim();
  }
  const main = holds ? `${holds.toLocaleString("en-US")} of ${steps(ds.length)} ${holds === 1 ? "stops and asks" : "stop and ask"} you first.` : blocked ? `Nobody asks you. ${blocked.toLocaleString("en-US")} of ${steps(ds.length)} ${blocked === 1 ? "is" : "are"} blocked.` : `${ds.length === 1 ? "The one step goes" : `All ${steps(ds.length)} go`} ahead. Nobody asks you.`;
  return `${main} ${gaps}`.trim();
}
