import { test } from "node:test";
import assert from "node:assert/strict";
import { kappa, wilson } from "../src/lib/stats.ts";

// The same cases as tests/test_stats.py, so the page and the Python export agree.
test("wilson matches the Python values", () => {
  const [lo, hi] = wilson(8, 10);
  assert.ok(Math.abs(lo - 0.4902) < 1e-4 && Math.abs(hi - 0.9433) < 1e-4);
  assert.deepEqual(wilson(0, 0), [0, 0]);
});

test("kappa textbook example is 0.4", () => {
  const a = [...Array(25).fill(true), ...Array(25).fill(false)];
  const b = [...Array(20).fill(true), ...Array(5).fill(false), ...Array(10).fill(true), ...Array(15).fill(false)];
  const k = kappa(a, b);
  assert.ok(Math.abs(k.observed! - 0.7) < 1e-9 && Math.abs(k.expected! - 0.5) < 1e-9 && Math.abs(k.kappa! - 0.4) < 1e-9);
});

test("kappa is undefined when both raters give one label, and lengths must match", () => {
  assert.equal(kappa([true, true], [true, true]).kappa, null);
  assert.throws(() => kappa([true], [true, false]));
});
