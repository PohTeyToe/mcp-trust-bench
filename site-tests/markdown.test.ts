import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inline, parse } from "../src/lib/markdown.ts";

test("inline bold, italic and code", () => {
  assert.deepEqual(inline("a **b** `c` *d*"), [
    { t: "text", v: "a " },
    { t: "strong", c: [{ t: "text", v: "b" }] },
    { t: "text", v: " " },
    { t: "code", v: "c" },
    { t: "text", v: " " },
    { t: "em", c: [{ t: "text", v: "d" }] },
  ]);
  assert.deepEqual(inline("2 * 3 * 4"), [{ t: "text", v: "2 * 3 * 4" }]);
});

test("blocks: paragraph, list with a nested list, table", () => {
  const b = parse("Hi there.\nSecond line.\n\n- one\n  - one.a\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n");
  assert.equal(b.length, 3);
  assert.equal(b[0].type, "p");
  assert.equal(b[0].type === "p" && b[0].lines.length, 2);
  assert.ok(b[1].type === "list" && b[1].items.length === 2 && b[1].items[0].sub?.type === "list");
  assert.ok(b[2].type === "table" && b[2].head.length === 2 && b[2].rows[0].length === 2);
});

test("ordered lists keep their start number", () => {
  const b = parse("3. c\n4. d");
  assert.ok(b[0].type === "list" && b[0].ordered && b[0].start === 3 && b[0].items.length === 2);
});

test("every recorded answer parses and keeps all of its words", () => {
  const site = JSON.parse(readFileSync(new URL("../src/data/site.json", import.meta.url), "utf8"));
  const words = (s: string) => s.replace(/[*`|#\-:]/g, " ").split(/\s+/).filter(Boolean);
  const flat = (x: unknown): string => (typeof x === "string" ? x + " " : Array.isArray(x) ? x.map(flat).join("") : x && typeof x === "object" ? Object.entries(x).filter(([k]) => k !== "t" && k !== "type" && k !== "ordered" && k !== "start" && k !== "level").map(([, v]) => flat(v)).join("") : "");
  for (const r of site.runs) {
    if (!r.answer) continue;
    const got = words(flat(parse(r.answer)));
    const want = words(r.answer.replace(/^\s*\d+[.)]\s/gm, " "));
    assert.deepEqual(got.join(" "), want.join(" ").replace(/\s+/g, " "), r.id);
  }
});
