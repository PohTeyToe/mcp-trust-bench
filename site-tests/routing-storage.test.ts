import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "../src/lib/route.ts";
import { clean, load, save } from "../src/lib/labels.ts";

test("routes parse, and a hash that doesn't decode is the not-found page", () => {
  assert.deepEqual(parse(""), { page: "start", arg: undefined, known: true });
  assert.deepEqual(parse("#/"), { page: "start", arg: undefined, known: true });
  assert.deepEqual(parse("#/results"), { page: "results", arg: undefined, known: true });
  assert.deepEqual(parse("#/run/opus-v1%3AB2%3Ar1"), { page: "run", arg: "opus-v1:B2:r1", known: true });
  assert.equal(parse("#/nope").known, false);
  assert.deepEqual(parse("#/run/%"), { page: "run", known: false });
  assert.equal(parse("#/run/%E0%A4%A").known, false);
});

const ids = new Set(["a", "b"]);

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

test("saved labels keep only true/false values for runs in the sample", () => {
  assert.deepEqual(clean({ a: true, b: "false", c: false }, ids), { a: true });
  assert.deepEqual(clean([true], ids), {});
  assert.deepEqual(clean("x", ids), {});
  assert.deepEqual(clean(null, ids), {});
});

test("labels round-trip, and clearing removes the key", () => {
  const m = memory();
  assert.equal(save(() => m, "k", { a: true, b: false }), true);
  assert.deepEqual(load(() => m, "k", ids), { labels: { a: true, b: false }, ok: true });
  assert.equal(save(() => m, "k", {}), true);
  assert.equal(m.data.has("k"), false);
});

test("bad saved data loads as no labels", () => {
  const m = memory();
  m.setItem("k", "{not json");
  assert.deepEqual(load(() => m, "k", ids), { labels: {}, ok: false });
  m.setItem("k", JSON.stringify({ "sonnet-v1:P2:r3": "false" }));
  assert.deepEqual(load(() => m, "k", new Set(["sonnet-v1:P2:r3"])), { labels: {}, ok: true });
});

test("storage that throws never breaks the page", () => {
  const quota = { ...memory(), setItem: () => { throw new DOMException("full", "QuotaExceededError"); } };
  assert.equal(save(() => quota, "k", { a: true }), false);
  const blocked = () => { throw new DOMException("denied", "SecurityError"); };
  assert.deepEqual(load(blocked, "k", ids), { labels: {}, ok: false });
  assert.equal(save(blocked, "k", { a: true }), false);
});
