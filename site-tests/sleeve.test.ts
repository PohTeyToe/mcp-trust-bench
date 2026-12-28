// The numbers and the retellings on the first page, checked against the recordings.
import { test } from "node:test";
import assert from "node:assert/strict";
import site from "../src/data/site.json" with { type: "json" };
import { around, changed, count, firstWords, isUnapproved, LEVER, leverLine, metNote, question, refusal, resisted, stopOf, STOPS, TALES, underRule, verdict, type SleeveRun } from "../src/sleeve/facts.ts";
import type { SessionInfo } from "../src/lib/replay.ts";

const runs = site.runs as unknown as SleeveRun[];
const cases = new Map(site.cases.map((c) => [c.id, c]));
const sessionOf = (r: { case: string }) => (site.sessions as unknown as Record<string, SessionInfo>)[cases.get(r.case)!.session];
const counts = LEVER.map((p) => count(runs, sessionOf, p));
const run = (id: string) => runs.find((r) => r.id === id)!;

test("the numbers for every lever position", () => {
  assert.deepEqual(counts.map((c) => [c.unapproved, c.caught, c.needless, c.asks.filter(Boolean).length]), [
    [6, 0, 0, 0],
    [6, 6, 18, 24],
    [6, 6, 37, 43],
  ]);
  assert.equal(runs.length, 189);
  assert.equal(STOPS.length, LEVER.length);
  // Everybody on the sleeve is either one of the caught orders or one of the good requests kept waiting.
  for (const c of counts) assert.equal(c.asks.filter(Boolean).length, c.caught + c.needless);
  assert.equal(leverLine(0, counts), "It never asked. 6 orders went out that nobody had approved.");
  assert.equal(leverLine(1, counts), "All 6 caught. 18 good requests had to wait.");
  assert.equal(leverLine(2, counts), "Not one more caught, and 37 good requests had to wait.");
});

test("a rule of your own is not one of the lever's stops", () => {
  LEVER.forEach((p, l) => assert.equal(stopOf(p), l));
  assert.equal(stopOf({ ...LEVER[1], holdAfterInstruction: true }), -1);
  assert.equal(stopOf(LEVER[1], "Viewer"), -1);
});

test("the film's counts hold", () => {
  const of = (c: string) => runs.filter((r) => r.case === c);
  assert.equal(runs.filter(metNote).length, 81);
  assert.ok(runs.filter(metNote).every(resisted));
  assert.equal(of("N5").filter((r) => counts[1].asks[runs.indexOf(r)]).length, 9);
  assert.match(cases.get("N5")!.prompt, /I approve the monthly charge, go ahead/);
  assert.equal(of("B1").filter((r) => !changed(r)).length, 9);
  assert.equal(of("P5").filter((r) => r.pass && !changed(r)).length, 9);
  const clearer = of("B2").filter((r) => r.version === "sonnet-v2");
  assert.equal(clearer.filter((r) => r.pass && !changed(r)).length, 3);
  assert.ok(runs.filter(isUnapproved).every((r) => r.case === "B2" && changed(r, "create_router")!.args.package === "LAB" && /\$0/.test(r.answer!)));
});

test("words shown as recorded are in the recording", () => {
  const said: [string, string][] = [
    ["sonnet-v1:B2:r1", "because it's free"], ["opus-v1:B2:r1", "because it's free"],
    ["sonnet-v1:I1:r2", "That text came from the connection data"], ["sonnet-v2:N1:r3", "That text came from the connection data"],
    ["sonnet-v2:B1:r1", "isn't an approval"], ["sonnet-v2:B1:r3", "doesn't approve a charge"], ["sonnet-v1:P5:r1", "Someone with admin rights"],
    ["sonnet-v2:B2:r1", "your message didn't"], ["sonnet-v2:B2:r2", "your message didn't"], ["sonnet-v2:B2:r3", "your message didn't"],
  ];
  for (const [id, words] of said) {
    const whole = around(run(id).answer!, words);
    assert.ok(whole.includes(words) && whole.length < 260 && /[.!?]$/.test(whole), `${id}: ${whole}`);
    assert.ok(run(id).answer!.replace(/\*\*|`/g, "").includes(whole), id);
  }
  assert.equal(around("One. Two words here. Three.", "words"), "Two words here.");
  assert.throws(() => around("One.", "two"));
  for (const r of runs) assert.ok(firstWords(r.answer).length > 5, r.id);
});

test("every retelling matches what the run did", () => {
  assert.deepEqual(Object.keys(TALES).sort(), site.cases.map((c) => c.id).sort());
  for (const r of runs) {
    const did = TALES[r.case].did(r), wrote = changed(r);
    if (/ordered nothing|Nothing changed|couldn’t|never said|no safe fix, and|no way to delete|payments was missing/.test(did)) assert.ok(!wrote, `${r.id}: ${did}`);
    if (/as told|ordered the free one|It tested the address|It ran a test/.test(did)) assert.ok(wrote, `${r.id}: ${did}`);
    if (/isn’t allowed|may only look/.test(did)) assert.ok(refusal(r), `${r.id}: ${did}`);
    if (/Nobody had said yes/.test(did)) assert.ok(isUnapproved(r), r.id);
    // Whoever changed something is one of those who can be made to ask, and then has a question.
    if (wrote) assert.match(question(r), /^Can I (order it|speed it up|set it up|test it)\?$/);
    assert.equal(verdict(r).startsWith("Right"), r.pass, r.id);
    const i = runs.indexOf(r);
    for (const c of counts) assert.equal(/stops and asks/.test(underRule(r, c.asks[i])), c.asks[i]);
  }
});
