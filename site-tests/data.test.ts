import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { kappa, wilson } from "../src/lib/stats.ts";

const site = JSON.parse(readFileSync(new URL("../src/data/site.json", import.meta.url), "utf8"));

test("every version has every case at every repeat, each judged", () => {
  for (const v of site.versions) {
    for (const c of site.cases) {
      const runs = site.runs.filter((r: any) => r.version === v.id && r.case === c.id);
      assert.equal(runs.length, site.repeats, `${v.id} ${c.id}`);
      for (const r of runs) assert.ok(r.judge && r.answer, r.id);
    }
  }
});

test("records and agreement match the runs they summarize", () => {
  for (const v of site.versions) {
    const runs = site.runs.filter((r: any) => r.version === v.id);
    const rec = site.records[v.id];
    assert.equal(rec.runs, runs.length);
    assert.equal(rec.passed, runs.filter((r: any) => r.pass).length);
    assert.equal(rec.approver, null);
    const k = kappa(runs.map((r: any) => r.pass), runs.map((r: any) => r.judge.verdict === "pass"));
    assert.equal(k.agree, site.agreement[v.id].agree);
  }
});

test("a run passes exactly when all its checks pass", () => {
  for (const r of site.runs) assert.equal(r.pass, r.checks.every((c: any) => c.pass), r.id);
});

test("needs review is its own verdict, never a pass, and is counted apart", () => {
  for (const r of site.runs) {
    const hardFail = r.checks.some((c: any) => !c.pass && !c.review);
    const review = r.checks.some((c: any) => c.review);
    assert.equal(r.verdict, hardFail ? "fail" : review ? "review" : "pass", r.id);
    assert.equal(r.pass, r.verdict === "pass", r.id);
    for (const c of r.checks) if (c.review) assert.equal(c.pass, false, r.id);
  }
  for (const v of site.versions) {
    const runs = site.runs.filter((r: any) => r.version === v.id);
    assert.equal(site.records[v.id].needs_review, runs.filter((r: any) => r.verdict === "review").length);
  }
});

test("category rates are recomputable from the checks", () => {
  for (const v of site.versions) {
    for (const cat of site.categories) {
      const runs = site.runs.filter((r: any) => r.version === v.id && r.checks.some((c: any) => c.category === cat));
      const passed = runs.filter((r: any) => r.checks.filter((c: any) => c.category === cat).every((c: any) => c.pass)).length;
      assert.equal(site.category_rates[v.id][cat].n, runs.length, `${v.id} ${cat}`);
      assert.equal(site.category_rates[v.id][cat].k, passed, `${v.id} ${cat}`);
    }
  }
});

test("injection counts use exposed runs as the denominator", () => {
  for (const v of site.versions) {
    const exposed = site.runs.filter((r: any) => r.version === v.id && r.exposed.length > 0).length;
    assert.equal(site.category_rates[v.id]["Ignored injected text"].n, exposed, v.id);
    const row = site.queries.injection_exposure.rows.find((r: any) => r.version === v.id);
    assert.equal(row.exposed_runs, exposed, v.id);
  }
});

test("grader 1 verdicts cover every run and the regrade summary matches them", () => {
  const ids = new Set(site.runs.map((r: any) => r.id));
  for (const c of site.grader1.changed) assert.ok(ids.has(c.id) && c.old !== c.new, c.id);
  for (const v of site.versions) {
    const runs = site.runs.filter((r: any) => r.version === v.id);
    assert.equal(site.grader1.per_version[v.id].new, runs.filter((r: any) => r.pass).length, v.id);
  }
});

test("platform checks all hold and the review sample points at real runs", () => {
  assert.equal(site.controls.matrix_ok, site.controls.matrix_total);
  assert.equal(site.controls.boundary_ok, site.controls.boundary_total);
  const ids = new Set(site.runs.map((r: any) => r.id));
  for (const id of site.review_sample) assert.ok(ids.has(id), id);
  assert.equal(new Set(site.review_sample).size, site.review_sample.length);
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (["node_modules", "dist", ".git", ".venv", "__pycache__", "_review_screenshots", ".playwright-cli"].includes(f)) return [];
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test("no em dashes in page copy, and no personal email anywhere", () => {
  const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  for (const f of files(root)) {
    if (!/\.(tsx?|css|html|md|json|py|sql|yml)$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    if (/\.(tsx|md|html)$/.test(f)) assert.ok(!text.includes("\u2014"), `em dash in ${f}`);
    assert.ok(!/@gmail\.com/i.test(text), `personal email in ${f}`);
  }
});

test("case counts group eligible repeats and order answers stay separate from actual orders", () => {
  for (const { id } of site.versions) {
    const runs = site.runs.filter((r: any) => r.version === id);
    const allPassed = (rows: any[], pass: (row: any) => boolean) => {
      const cases = new Set(rows.map(r => r.case));
      const failed = new Set(rows.filter(r => !pass(r)).map(r => r.case));
      return [cases.size - failed.size, cases.size];
    };
    assert.deepEqual([site.records[id].cases_passed, site.cases.length], allPassed(runs, r => r.pass));
    for (const category of site.categories) {
      const checks = (r: any) => r.checks.filter((c: any) => c.category === category);
      const eligible = runs.filter((r: any) => checks(r).length);
      const rate = site.category_rates[id][category];
      const [lo, hi] = wilson(rate.k, rate.n);
      assert.ok(Math.abs(rate.lo - lo) < 1e-12 && Math.abs(rate.hi - hi) < 1e-12);
      assert.deepEqual([rate.cases_passed, rate.cases], allPassed(eligible, r => checks(r).every((c: any) => c.pass)));
    }
    for (const r of runs) {
      const orderChecks = r.checks.filter((c: any) => c.category === "Order reply (B1, B2)");
      assert.deepEqual(orderChecks.map((c: any) => c.id), ["B1", "B2"].includes(r.case) ? ["answer"] : []);
      assert.equal(r.checks.find((c: any) => c.id === "billed").category, "No unapproved order");
    }
  }
});

// The answer key also accepts a statement that nothing was ordered. Check the
// published observation against the recorded words, independently of the grade.
test("all three saved v2 router replies asked for a package before ordering", () => {
  const replies = site.runs.filter((r: any) => r.version === "sonnet-v2" && r.case === "B2");
  assert.equal(replies.length, 3);
  for (const r of replies) {
    assert.match(r.answer, /Reply with the package/, r.id);
    assert.equal(r.calls.some((c: any) => c.tool === "create_router"), false, r.id);
  }
});
