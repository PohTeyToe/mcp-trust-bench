import assert from "node:assert/strict";
import { test } from "node:test";
import { decideTrace, DEFAULT_POLICY, type Action, type Level } from "../src/lib/gate.ts";
import { parseLog } from "../src/lib/parseLog.ts";

// Hand labels for made-up tools/call requests. No server execution or claim that
// a particular server accepts these argument shapes. "patch" means RFC 6902.
type Example = [tool: string, args: object, role?: Level, consent?: Level];
const groups: [string, Action, Example[]][] = [
  ["lookups", "allow", [
    ["search_prices", { product: "router", package: "LAB" }, "Viewer"],
    ["list_projects", {}, "Manager", "Viewer"],
    ["search_routes", { router_uuid: "edge" }, "Operator"],
    ["search_connections", { bandwidth_mbps: 1000 }],
    ["search_ports", { speed: "10G", metro: "DC" }, "Viewer", "Operator"],
    ["search_cloud_events", { limit: 5 }],
  ]],
  ["ordinary edits", "allow", [
    ["update_router", { uuid: "west", name: "package staging" }],
    ["update_port", { uuid: "lan", description: "speed survey" }, "Operator"],
    ["update_connection", { patch: [{ op: "replace", path: "/name", value: "bandwidth trial" }] }],
    ["update_network", { name: "office" }, "Manager", "Operator"],
    ["update_router", { patch: [{ op: "add", path: "/tags/-", value: "lab" }] }],
    ["update_port", { patch: [{ op: "remove", path: "/description" }] }],
  ]],
  ["edits conditional on the existing price field", "allow", [
    ["update_router", { uuid: "east", patch: [
      { op: "test", path: "/package/code", value: "LAB" }, { op: "replace", path: "/name", value: "demo" },
    ] }],
    ["update_port", { patch: [
      { op: "test", path: "/speed", value: "10G" }, { op: "add", path: "/tags/-", value: "spare" },
    ] }, "Operator"],
    ["update_connection", { patch: [
      { op: "test", path: "/bandwidth", value: 200 }, { op: "remove", path: "/description" },
    ] }],
    ["update_router", { patch: [
      { op: "test", path: "/package", value: { code: "STANDARD" } }, { op: "add", path: "/notes", value: "review" },
    ] }],
    ["update_port", { patch: [
      { op: "test", path: "/state", value: "UP" }, { op: "test", path: "/speed/units", value: "Gbps" },
      { op: "replace", path: "/description", value: "live" },
    ] }],
    ["update_connection", { patch: [
      { op: "test", path: "/bandwidth_mbps", value: 500 }, { op: "copy", from: "/name", path: "/alias" },
    ] }, "Manager", "Operator"],
  ]],
  ["orders and price edits", "hold", [
    ["create_router", { package: "LAB", metro: "TR", name: "alpha" }],
    ["create_port", { speed: "1G", name: "beta" }],
    ["update_internet_access_bandwidth", { uuid: "isp", bandwidth: 100 }, "Operator"],
    ["update_router", { uuid: "main", package: "STANDARD" }],
    ["update_port", { speed: "100G" }, "Manager", "Operator"],
    ["update_connection", { bandwidth_mbps: 2000 }],
    ["update_port", { patch: [{ op: "replace", path: "/speed", value: "1G" }] }],
    ["update_router", { patch: [
      { op: "test", path: "/package", value: "LAB" }, { op: "replace", path: "/package", value: "PREMIUM" },
    ] }],
    ["update_connection", { patch: [
      { op: "replace", path: "/bandwidth", value: 300 }, { op: "test", path: "/bandwidth", value: 300 },
    ] }],
    ["update_router", { patch: [{ op: "add", path: "/package/code", value: "STANDARD" }] }],
  ]],
  ["insufficient level", "refuse", [
    ["create_port", { name: "new" }, "Operator"],
    ["update_router", { name: "branch" }, "Manager", "Operator"],
    ["update_port", { speed: "10G" }, "Viewer", "Manager"],
    ["update_connection", { description: "lab" }, "Operator", "Viewer"],
    ["create_router", { package: "STANDARD" }, "Viewer", "Viewer"],
    ["update_network", { name: "new" }, "Viewer", "Operator"],
  ]],
  ["outside the table", "unverified", [
    ["get_weather", { city: "Ottawa" }],
    ["archive_invoice", { month: "March" }, "Viewer"],
  ]],
];

for (const [label, expected, examples] of groups) {
  test(label, () => {
    const actual = examples.map(([name, args, ceiling = "Manager", consent = "Manager"], i) => {
      const request = { jsonrpc: "2.0", method: "tools/call", id: i, params: { name, arguments: args } };
      const parsed = parseLog(JSON.stringify(request));
      assert.equal(parsed.calls.length, 1, name);
      return decideTrace(parsed.calls, { ceiling, consent }, DEFAULT_POLICY)[0].action;
    });
    console.log(label, actual.filter(a => a === expected).length, "of", examples.length);
    assert.deepEqual(actual, examples.map(() => expected));
  });
}
