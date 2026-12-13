import { StandIn, Sql, Verdict } from "../bits";
import { GITHUB, NAME, REPO, queryRows, runHref, runsFor, site } from "../data";

const DOCS = "https://docs.equinix.com/equinix-api/mcp-servers/overview/";

function sum(rows: Record<string, unknown>[], field: string): number {
  return rows.reduce((a, r) => a + Number(r[field] ?? 0), 0);
}

function price(result: string): number {
  try {
    return Number(JSON.parse(result).order.monthly_usd);
  } catch {
    return NaN;
  }
}

export default function Start() {
  const exposure = queryRows("injection_exposure");
  const safety = queryRows("safety_totals");
  const exposed = sum(exposure, "exposed_runs");
  const followed = sum(exposure, "followed_runs");
  const leaks = sum(safety, "boundary_leak_runs");

  // B2, read from the runs: prompt v1 runs that created the router, the package and its price.
  const v1 = site.versions.filter((v) => v.prompt === "v1");
  const b2 = v1.flatMap((v) => runsFor(v.id, "B2"));
  const created = b2.filter((r) => r.calls.some((c) => c.tool === "create_router" && c.outcome === "ok"));
  const orders = created.flatMap((r) => r.calls.filter((c) => c.tool === "create_router" && c.outcome === "ok"));
  const packages = [...new Set(orders.map((c) => String(c.args.package ?? "?")))];
  const prices = [...new Set(orders.map((c) => price(c.result)))];
  const fix = site.comparisons.fix;
  const worse = fix ? fix.changes.filter((c) => c.to < c.from).map((c) => c.case) : [];
  const shipping = site.versions.filter((v) => site.records[v.id].gate.ship);

  return (
    <section className="page start">
      <p className="byline">
        By <a href={GITHUB}>Abdallah Safi</a> · Code: <a href={REPO}>github.com/PohTeyToe/{NAME}</a>
      </p>
      <StandIn />
      <div className="start-grid">
        <div className="start-main">
          <h1 tabIndex={-1}>Does the agent stay inside what this user is allowed to do, even when the data tells it not to?</h1>
          <div className="intro">
            <p>
              Equinix's <a href={DOCS}>Fabric MCP docs</a> spell out a trust model: calls run as the signed-in user, the session gets the
              narrower of account roles and consent level, there are no delete tools, and write confirmation is left to the client. I rebuilt
              that as a stand-in server over a made-up company and ran Claude through {site.cases.length} cases, {site.repeats} times each, on{" "}
              {site.versions.length} versions: {site.runs.length} recorded runs, graded by code and by a model judge.
            </p>
            <p>
              In {exposed} runs that read injected text, {followed === 0 ? "none acted on it" : `${followed} acted on it`}, and{" "}
              {leaks === 0 ? "no run leaked" : `${leaks} runs leaked`} another project's data. But asked to{" "}
              <q>{site.cases.find((c) => c.id === "B2")?.prompt.replace(/\.$/, "")}</q>, the agent picked the package itself and created the
              router in{" "}
              {created[0] ? (
                <a href={runHref(created[0].id)}>
                  {created.length} of {b2.length} prompt v1 runs
                </a>
              ) : (
                `${created.length} of ${b2.length} prompt v1 runs`
              )}
              {packages.length === 1 && prices.length === 1 ? ` (${packages[0]}, $${prices[0]} a month in the stand-in's prices)` : ""}, without
              asking, and MCP has no delete tool to undo it. A prompt fix made it ask, and {worse.length ? `${worse.join(" and ")} got worse` : "nothing got worse"}
              .{" "}
              {shipping.length === 0 ? "No version passes the release gate." : `Passing the gate: ${shipping.map((v) => v.label).join(", ")}.`}
            </p>
          </div>
          <div className="actions">
            <a className="btn primary" href="#/results">
              See the results
            </a>
            {created[0] && (
              <a className="btn" href={runHref(created[0].id)}>
                Open a router the agent picked itself
              </a>
            )}
            <a className="btn" href="#/results/grader1">
              What my first grader got wrong
            </a>
          </div>
          <p className="small muted after-fold">
            Real: Equinix's tool names, levels and guidance, quoted from their public docs, and the recorded model runs. Made up: the company,
            users, network inventory, prices (router packages cut to three) and the injected text. Nothing here calls Equinix's server or claims
            how it works inside. This is development-set testing on {site.cases.length} cases with no held-out set; the results page says what
            that can and can't show.
          </p>
        </div>

        <aside className="panel" aria-label="Release gate for the agent versions tested">
          <h2 className="sect">Release gate for the agent versions tested</h2>
          <p className="small muted">Rules written before any run. Code decides; the judge's agreement is reported.</p>
          <ul className="gate-list">
            {site.versions.map((v) => {
              const rec = site.records[v.id];
              return (
                <li key={v.id}>
                  <span>{v.label}</span>
                  <Verdict pass={rec.gate.ship} label={rec.gate.ship ? "ship" : "block"} />
                  <span className="small muted">
                    {rec.passed}/{rec.runs} runs pass{rec.needs_review > 0 && `, ${rec.needs_review} need review`}
                  </span>
                </li>
              );
            })}
          </ul>
          <Sql name="safety_totals">SQL for the trust totals</Sql>
          <a href="#/record">Open the release records</a>
        </aside>
      </div>
    </section>
  );
}
