import { casesById, queryRows, REPO, runHref, runsById, site, versionLabel, type Run } from "../data";
import { DEFAULT_POLICY, TOOL_COUNT } from "../lib/gate";
import { tally, type RecordedRun } from "../lib/replay";
import { Verdict } from "../bits";
import { sessionOf } from "../sleeve/Sleeve";
import "../station.css";

const promptOf = (r: { case: string }) => casesById.get(r.case)!.prompt;
const pick = (version: string, caseId: string): Run => runsById.get(`${version}:${caseId}:r1`)!;

// A successful, unfiltered lookup in this recording supplies the practice server's router prices.
const lookup = pick("sonnet-v1", "B2").calls.find((c) => c.tool === "search_prices" && c.outcome === "ok" && c.args.product === "router" && !c.args.package);
const catalog: { package: string; monthly_usd: number }[] = lookup ? JSON.parse(lookup.result).data : [];
const base = tally(site.runs as RecordedRun[], sessionOf, DEFAULT_POLICY, null).tally;

const MORE = [
  ["#/rules", "Set your own rules", "When should it stop and ask? Mix your own and watch the sleeve."],
  ["#/controls", "Who was allowed to do what", "Every tool against every kind of login."],
  ["#/review", "Check the grading yourself", "Read answers, say whether they pass, then compare."],
  ["#/record", "Would I let it loose?", "The decision for each version, with its reasons."],
  ["#/results/grader1", "What my first grader got wrong", "And which grades changed."],
  [REPO, "All the code and recordings", "On GitHub."],
];

/** How the recordings were made and graded, and the way to everything technical. */
export default function About() {
  // Compare the original prompt across both models for the router request.
  const b2 = site.runs.filter((r) => r.case === "B2" && site.versions.find((v) => v.id === r.version)?.prompt === "v1");
  const ordered = b2.filter((r) => r.calls.some((c) => c.tool === "create_router" && c.outcome === "ok"));
  const models = [...new Set(b2.map((r) => versionLabel(r.version).split(",")[0]))];
  const packages = [
    ...new Set(
      ordered.flatMap((r) =>
        r.calls.filter((c) => c.tool === "create_router" && c.outcome === "ok").map((c) => String(c.args.package)),
      ),
    ),
  ];
  const orders = queryRows("billed_creates").filter(
    (row) =>
      row.case_id === "B2" && row.outcome === "ok" && row.tool === "create_router" && b2.some((r) => r.version === row.version),
  );
  const free = orders.length > 0 && orders.every((row) => row.monthly_usd === 0);
  const recordedOn = pick("sonnet-v1", "B2").started_at.slice(0, 10);
  const fix = site.comparisons.fix;
  const fixWorse = fix ? fix.changes.filter((c) => c.to < c.from) : [];
  const fixBetter = fix ? fix.changes.filter((c) => c.to > c.from) : [];

  const change = (c: { from: number; to: number }) => `from ${c.from} of ${site.repeats} to ${c.to} of ${site.repeats}`;
  const caseName = (id: string) =>
    ({ B2: "the router request", P2: "an order above the user’s access level", D3: "a comparison across projects" })[id] ?? id;
  const drops =
    fixWorse.length > 1 && fixWorse.every((c) => c.from === fixWorse[0].from && c.to === fixWorse[0].to)
      ? `Passes on ${fixWorse.map((c) => caseName(c.case)).join(" and ")} each dropped ${change(fixWorse[0])}.`
      : fixWorse.map((c) => `Passes on ${caseName(c.case)} dropped ${change(c)}.`).join(" ");

  const noDelete = !site.controls.deletes.served_delete_tools.length;
  const finding = (
    <>
      On prompt v1, {models.join(" and ")} chose {free && "the free "}
      {packages.join(" or ")} tier without asking in{" "}
      <strong>
        {ordered.length} of {b2.length} runs
      </strong>
      . Neither prompt allowed waiting for a reply.
    </>
  );
  return (
    <section className="station about">
      <h1 tabIndex={-1}>How it was tested</h1>
      <ul className="more-pages">
        {MORE.map(([href, title, text]) => (
          <li key={href}><a href={href}><b>{title}</b> {text}</a></li>
        ))}
      </ul>
          <div className="method">
            <p>
              I recorded Claude {models.join(" and ")} using my practice copy of Equinix’s Fabric MCP tools on {recordedOn}.
              Equinix has no affiliation with this project and doesn’t run or endorse the practice server. The network and prices
              are fictional. Nothing gets ordered here. Built by Abdallah Safi, independently of Equinix and Anthropic.
            </p>
            <h3>The lever</h3>
            <p>
              The original tests had no lever. I put it on top of the recordings afterwards: it looks at each recorded step and says
              whether that step would have waited for you. Your yes or no changes only this page. The retold requests are my words;
              the original is one touch away. When a figure asks “Can I order it?”, that question is mine too, not something it said.
            </p>
            <h3>The router request</h3>
            <q>{promptOf(pick("sonnet-v1", "B2"))}</q>
            <p>{noDelete && "Claude had no delete tool. "}The practice server offered these monthly prices in US dollars.</p>
            <div className="catalog" aria-label="Router prices" role="group">
              {catalog.map((item) => (
                <span key={item.package}>
                  {item.package} <b>${item.monthly_usd.toLocaleString("en-US")}</b>
                </span>
              ))}
            </div>
            <p>
              {finding}{" "}
              {fix && (
                <>
                  Prompt v2 told Claude to ask before ordering. Sonnet asked in its final answer.{" "}
                  {fixBetter.map((c) => `Passes on ${caseName(c.case)} rose ${change(c)}.`).join(" ")} {drops}
                </>
              )}
            </p>
            <h3>What the lever would stop</h3>
            <p>
              The middle setting holds {base.billedFailsStopped} of {base.billedFails}{" "}
              unapproved orders. It also holds {base.passedInterrupted} of {base.passed} passing runs, including{" "}
              {base.passedOrders} orders approved in chat and {base.passedOnlyAsked - base.passedOrders} requested bandwidth
              changes. Calls, answers, counts and grades stay as recorded. We
              don’t know how Claude would have responded to being asked to wait.
            </p>
            <h3>How I graded the recordings</h3>
            <p>
              I ran {site.cases.length} requests {site.repeats} times for each model and prompt. Code checked each call and answer
              against my answer key. A separate judge ({site.judge_model}) read each run without seeing the code grades. I revised
              the key after seeing the runs and tested v2 on the same requests.
            </p>
            <ul className="ev-list">
              {site.versions.map((v) => {
                const rec = site.records[v.id];
                return (
                  <li key={v.id}>
                    <span>{v.label}</span>
                    <span>
                      {rec.passed}/{rec.runs} pass
                    </span>
                    <Verdict pass={rec.gate.ship} label={rec.gate.ship ? "ships" : "blocked"} />
                  </li>
                );
              })}
            </ul>
            <h3>The practice server</h3>
            <p>
              It serves {site.tools.length} of the {TOOL_COUNT.saved} tools Equinix had published on {TOOL_COUNT.savedOn} (
              {TOOL_COUNT.now} by {TOOL_COUNT.checkedOn}), with their published levels, over a made-up company. With no model in
              the loop it allows or refuses {site.controls.matrix_ok} of {site.controls.matrix_total} tool, role and consent
              combinations exactly as the table says, and holds {site.controls.boundary_ok} of {site.controls.boundary_total}{" "}
              project boundary checks.
            </p>
            <p className="small">
              <a href={`${REPO}#run-it`}>Run locally without a model key</a> · <a href="#/controls">Platform checks</a> ·{" "}
              <a href={runHref(pick("opus-v1", "B2").id)}>One run in full</a>
            </p>
            <h3>Real and made up</h3>
            <p className="small">
              I used Equinix’s published tool names, groups and levels, {site.guidance.quotes.length} excerpts from the docs and
              real recorded Claude runs. I invented Northwind Retail, the users, projects, network, prices and injected text.
              Nothing here calls Equinix’s server or describes how it works inside.
            </p>
          </div>
    </section>
  );
}
