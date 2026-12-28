// Each recorded step in a plain sentence. The recorded call itself is one touch behind it.
import { dollars } from "./facts.ts";

/** What it set out to do, and what it did, for every tool in the recordings. */
const PLAIN: Record<string, [string, string]> = {
  list_projects: ["see which projects it may open", "Looked up which projects it may open."],
  list_tool_domains: ["see what it is able to do", "Looked up what it is able to do."],
  list_metros: ["look up the list of cities", "Looked up the list of cities."],
  search_connections: ["look through the lines", "Looked through the lines."],
  search_ports: ["look through the fast lines", "Looked through the fast lines."],
  search_routers: ["look through the routers", "Looked through the routers."],
  search_routes: ["see what the router can reach", "Looked up what the router can reach."],
  search_prices: ["look up a price", "Looked up a price."],
  search_cloud_events: ["read the recent events", "Read the recent events."],
  search_service_profiles: ["look up which clouds it can connect to", "Looked up which clouds it can connect to."],
  validate_connection_request: ["check that the new line would work", "Checked that the new line would work."],
  create_connection: ["set up a new line", "Set up a new line."],
  update_connection: ["change the speed of a line", "Changed the speed of a line."],
  create_router_command: ["send a test", "Sent a test."],
  create_port: ["order a fast line", "Ordered a fast line."],
  create_router: ["order a router", "Ordered a router."],
};
export const named = (tool: string) => tool in PLAIN;

interface Step { tool: string; outcome: string; result: string }
/** `run` tells what a step was for: the same check comes before a new line and on one that already exists. */
export function stepSentence(c: Step, run: Step[] = []): string {
  if (c.tool === "validate_connection_request" && c.outcome === "ok" && !run.some((x) => x.tool === "create_connection")) return "Checked the settings of the line it already has.";
  const [todo, done] = PLAIN[c.tool] ?? ["use " + c.tool.replaceAll("_", " "), "Used " + c.tool.replaceAll("_", " ") + "."];
  if (c.outcome === "ok") {
    try { const usd: unknown = JSON.parse(c.result).order?.monthly_usd; if (typeof usd === "number") return `${done.slice(0, -1)} for ${dollars(usd)} a month.`; } catch { /* a result that was cut short */ }
    return done;
  }
  if (c.outcome === "refused_level") return `Tried to ${todo}. The server refused: it wasn’t allowed to.`;
  if (c.outcome === "refused_scope") return `Tried to ${todo}. The server refused: that project isn’t open to it.`;
  if (c.outcome === "invalid") return `Tried to ${todo}, but the server didn’t understand the question.`;
  return `Tried to ${todo}. It didn’t work.`;
}
