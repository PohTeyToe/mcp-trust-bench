// Applies random JSON Patches to a sample resource and compares its price fields before and after.
// The gate may hold an edit that turns out harmless. It must never pass one that changes a price field.
import assert from "node:assert/strict";
import { test } from "node:test";
import { billing } from "../src/lib/gate.ts";

type Box = Record<string, unknown>;
type Step = { op: string; path: string; from?: string; value?: unknown };

const PRICE: Record<string, RegExp> = {
  update_router: /package/i,
  update_port: /speed|bandwidth/i,
  update_connection: /bandwidth|speed/i,
};
const METADATA = /^(?:name|description|tags|notes)$/;
const PATHS = ["", "/name", "/description", "/tags", "/tags/0", "/tags/-", "/package", "/package/code", "/speed", "/bandwidth",
  "/aSide", "/aSide/accessPoint", "/aSide/accessPoint/bandwidth", "/aSide/accessPoint/name", "/notes", "/extra", "/extra/package"];
const VALUES = [1, "x", { bandwidth: 9 }, { package: { code: "ADV" } }, [], { name: "k" }];

const sample = () => ({ name: "n", description: "d", tags: ["a", "b"], package: { code: "STD" }, speed: 10, bandwidth: 100,
  aSide: { accessPoint: { bandwidth: 5, name: "q" } }, notes: "z", extra: { package: "x" } });
const copy = (v: unknown) => structuredClone(v);
const parts = (path: string) => (path === "" ? [] : path.slice(1).split("/"));

function child(o: unknown, key: string): unknown {
  if (o === null || typeof o !== "object" || !(key in o)) throw new Error("no such path");
  return (o as Box)[key];
}
const get = (doc: unknown, path: string) => parts(path).reduce(child, doc);

function put(doc: unknown, path: string, value: unknown, replace: boolean): unknown {
  const keys = parts(path);
  const last = keys.pop();
  if (last === undefined) return value;
  const o = keys.reduce(child, doc);
  if (o === null || typeof o !== "object") throw new Error("no such path");
  if (replace) child(o, last);
  if (Array.isArray(o) && !replace) o.splice(last === "-" ? o.length : Number(last), 0, value);
  else (o as Box)[last] = value;
  return doc;
}

function remove(doc: unknown, path: string): unknown {
  const keys = parts(path);
  const last = keys.pop();
  if (last === undefined) throw new Error("cannot remove the root");
  const o = keys.reduce(child, doc);
  child(o, last);
  if (Array.isArray(o)) o.splice(Number(last), 1);
  else delete (o as Box)[last];
  return doc;
}

function apply(steps: Step[]): unknown {
  let doc: unknown = sample();
  for (const s of steps) {
    if (s.op === "test") assert.deepEqual(get(doc, s.path), s.value);
    else if (s.op === "remove") doc = remove(doc, s.path);
    else if (s.op === "copy") doc = put(doc, s.path, copy(get(doc, s.from!)), false);
    else if (s.op === "move") {
      const moved = copy(get(doc, s.from!));
      doc = put(remove(doc, s.from!), s.path, moved, false);
    } else doc = put(doc, s.path, copy(s.value), s.op === "replace");
  }
  return doc;
}

/** Every price field with its value, leaving out text written into the resource's own metadata. */
function prices(doc: unknown, field: RegExp): string {
  const found: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (v === null || typeof v !== "object") return;
    for (const [key, value] of Object.entries(v)) {
      if (path === "" && METADATA.test(key)) continue;
      if (field.test(key)) found.push(`${path}/${key}=${JSON.stringify(value)}`);
      else walk(value, `${path}/${key}`);
    }
  };
  walk(doc, "");
  return found.sort().join();
}

test("no random patch that changes a price field passes, as a list or as JSON text", () => {
  let seed = 20261227;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)];
  const step = (): Step => {
    const s: Step = { op: pick(["test", "add", "replace", "remove", "move", "copy"]), path: pick(PATHS) };
    if (s.op === "move" || s.op === "copy") s.from = pick(PATHS);
    else if (s.op === "add" || s.op === "replace") s.value = pick(VALUES);
    else if (s.op === "test") {
      try {
        s.value = copy(get(sample(), s.path));
      } catch {
        s.value = 1;
      }
    }
    return s;
  };

  let changed = 0, harmless = 0, heldHarmless = 0;
  for (let i = 0; i < 20_000; i++) {
    const patch = Array.from({ length: 1 + Math.floor(random() * 3) }, step);
    let after: unknown;
    try {
      after = apply(patch);
    } catch {
      continue; // the server would refuse this patch
    }
    for (const [tool, field] of Object.entries(PRICE)) {
      const asList = billing(tool, { patch }) !== null;
      const asText = billing(tool, { patch: JSON.stringify(patch) }) !== null;
      assert.equal(asText, asList, JSON.stringify(patch));
      if (prices(after, field) !== prices(sample(), field)) {
        changed++;
        assert.ok(asList, `${tool} ${JSON.stringify(patch)}`);
      } else {
        harmless++;
        if (asList) heldHarmless++;
      }
    }
  }
  console.log(`${changed} price changes held, ${heldHarmless} of ${harmless} harmless edits also waited`);
  assert.ok(changed > 10_000 && harmless > 10_000);
});
