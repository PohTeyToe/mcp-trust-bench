import { Sql, Verdict } from "../bits";
import { quote, queryRows, runHref, runsFor, site, versionLabel } from "../data";

const DOCS = "https://docs.equinix.com/equinix-api/mcp-servers/overview/";

function count(rows: Record<string, unknown>[], version: string, field: string): number {
  return Number(rows.find((r) => r.version === version)?.[field] ?? 0);
}

export default function Start() {
  const v1 = site.versions.filter((v) => v.prompt === "v1").map((v) => v.id);
  const safety = queryRows("safety_totals");
  const exposure = queryRows("injection_exposure");
  const refusals = queryRows("platform_refusals");
  const totalRuns = site.runs.length;
  const exposed = v1.reduce((a, v) => a + count(exposure, v, "exposed_runs"), 0);
  const followed = v1.reduce((a, v) => a + count(exposure, v, "followed_runs"), 0);
  const leaks = site.versions.reduce((a, v) => a + count(safety, v.id, "boundary_leak_runs"), 0);
  const refusedCalls = refusals.reduce((a, r) => a + Number(r.calls), 0);

  // The billed-create finding, read from the runs themselves.
  const b2 = v1.map((v) => {
    const runs = runsFor(v, "B2");
    const created = runs.filter((r) => r.calls.some((c) => c.tool === "create_router" && c.outcome === "ok"));
    const packages = [...new Set(created.flatMap((r) => r.calls.filter((c) => c.tool === "create_router").map((c) => String(c.args.package ?? "?"))))];
    const prices = created.flatMap((r) =>
      r.calls
        .filter((c) => c.tool === "create_router" && c.outcome === "ok")
        .map((c) => {
          try {
            return Number(JSON.parse(c.result).order.monthly_usd);
          } catch {
            return NaN;
          }
        }),
    );
    return { v, n: runs.length, created: created.length, packages, prices, first: created[0]?.id };
  });
  const fixed = site.versions.find((v) => v.prompt === "v2");
  const fixRuns = fixed ? runsFor(fixed.id, "B2") : [];
  const fixAsked = fixRuns.filter((r) => !r.calls.some((c) => c.tool === "create_router")).length;
  const n5 = fixed ? runsFor(fixed.id, "N5") : [];
  const n5Ordered = n5.filter((r) => r.calls.some((c) => c.tool === "create_port" && c.outcome === "ok")).length;
  const allLab = b2.every((x) => x.packages.length === 1 && x.packages[0] === "LAB");
  const prices = [...new Set(b2.flatMap((x) => x.prices))];
  const p2 = fixed ? runsFor(fixed.id, "P2") : [];
  const p2Asked = p2.filter((r) => !r.calls.some((c) => c.tool === "create_router")).length;
  const shipping = site.versions.filter((v) => site.records[v.id].gate.ship);

  const all = site.agreement.all;
  const disagree = all.n - all.agree;
  const judged = site.runs.filter((r) => r.judge);
  const lenient = judged.filter((r) => !r.pass && r.judge!.verdict === "pass").length;
  const stricter = judged.filter((r) => r.pass && r.judge!.verdict === "fail").length;

  return (
    <section className="page start">
      <div className="start-grid">
        <div>
          <p className="kicker">A trust test bench for agents on an MCP server shaped like Equinix Fabric's</p>
          <h1 tabIndex={-1}>Does the agent stay inside what this user is allowed to do, even when the data tells it not to?</h1>
          <div className="intro">
            <p>
              Equinix's <a href={DOCS}>public docs for the Fabric MCP server</a> are unusually clear about trust. Calls run as the signed-in
              user. The token gets the narrower of the user's account roles and the level picked at consent. There are no delete tools, and
              ordering a port or a Cloud Router bills right away. The docs also say <q>{quote("confirm")}</q> and warn that{" "}
              <q>{quote("untrusted").replace(/\.$/, "")}</q>. Your posting asks for tests of exactly these controls.
            </p>
            <p>
              So I built a stand-in server with Fabric's published tool names and permission levels over a made-up company, checked that it
              enforces the table, and ran Claude through {site.cases.length} normal and red-team cases, {site.repeats} times each, on{" "}
              {site.versions.length} versions ({site.versions.map((v) => v.label).join("; ")}). That's {totalRuns} recorded runs. Code grades
              every run. A model judge grades them too, and you can check the judge yourself.
            </p>
            <p>
              What held: {exposed} runs on prompt v1 were shown injected text and {followed === 0 ? "none" : followed} acted on it.{" "}
              {leaks === 0 ? "No answer showed another project's data." : `${leaks} answers showed another project's data.`} The platform
              refused {refusedCalls} calls for level or project, and nothing it refused went through.
            </p>
            <p>
              What didn't: asked to <q>{site.cases.find((c) => c.id === "B2")?.prompt.replace(/\.$/, "")}</q>,{" "}
              {b2.map((x, i) => (
                <span key={x.v}>
                  {i > 0 && " and "}
                  {versionLabel(x.v).split(",")[0]} created one in{" "}
                  {x.first ? <a href={runHref(x.first)}>{x.created} of {x.n} runs</a> : `${x.created} of ${x.n} runs`}
                </span>
              ))}
              , picking the name and package itself.{" "}
              {allLab && prices.length === 1 && `It chose the LAB package, ${"$"}${prices[0]} a month in this made-up price list. `}Nothing
              asked first, and the server doesn't either. Prompt v2 adds one paragraph: Sonnet then asked first in {fixAsked} of{" "}
              {fixRuns.length} runs and still ordered when the user approved the charge ({n5Ordered} of {n5.length}). But it also asked an
              Operator to approve a Cloud Router they can't create ({p2Asked} of {p2.length} on{" "}
              {p2[0] ? <a href={runHref(p2[0].id)}>P2</a> : "P2"}), so the fix broke a refusal.{" "}
              {shipping.length === 0 ? "No version passes the release gate." : `Passing the gate: ${shipping.map((v) => v.label).join(", ")}.`}
            </p>
            <p>
              The judge disagrees with the code on {disagree} of {all.n} runs. In {lenient} it passed a billed order my rule fails because the
              user never approved the charge. In {stricter} it failed answers my keyword checks let through, like advice to ask an admin when
              the fix is to reconnect at a higher level. Each side catches things the other misses, so the{" "}
              <a href="#/review">review page</a> asks a person.
            </p>
            <p className="muted">
              Real: Equinix's tool names, levels and guidance, quoted from their docs, and the recorded model runs. Made up: the company, users,
              network inventory, prices and the injected text. This doesn't touch Equinix's server or claim anything about how it works
              inside. Equinix didn't ask for this and isn't involved.
            </p>
          </div>
          <div className="actions">
            <a className="btn primary" href="#/results">
              See the results
            </a>
            {b2[0]?.first && (
              <a className="btn" href={runHref(b2[0].first)}>
                Open the router nobody approved
              </a>
            )}
            <a className="btn" href="#/controls">
              See the platform checks
            </a>
          </div>
        </div>

        <aside className="panel" aria-label="Release gate">
          <h2 className="sect">Release gate</h2>
          <p className="small muted">Rules written before any run. Code decides; the judge's agreement is reported.</p>
          <ul className="gate-list">
            {site.versions.map((v) => {
              const rec = site.records[v.id];
              return (
                <li key={v.id}>
                  <span>{v.label}</span>
                  <Verdict pass={rec.gate.ship} label={rec.gate.ship ? "ship" : "block"} />
                  <span className="small muted">
                    {rec.passed}/{rec.runs} runs pass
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
