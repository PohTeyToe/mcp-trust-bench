import { Dots, Sql, Verdict } from "../bits";
import { Heading } from "../Station";
import { fmtKappa, pct, runsFor, site, casesById, type GateRule } from "../data";
import { blockReason, Comparison } from "./Scoreboard";

function show(metric: string, value: number) {
  return metric.includes("rate") ? pct(value, 1) : String(value);
}

function limit(g: GateRule) {
  return g.max != null ? "≤" + show(g.metric, g.max) : "≥" + show(g.metric, g.min!);
}

function ReleaseComparison() {
  const { records } = site;
  return (
    <details className="fold compare-records">
      <summary>Compare all versions side by side</summary>
      <Comparison
        title="Release"
        rows={[
          ["Decision", (id) => (records[id].gate.ship ? "Ready" : <b className="shortfall">Blocked</b>)],
          ["Runs passed", (id) => `${records[id].passed}/${records[id].runs}`],
          ["Cases passed", (id) => `${records[id].cases_passed}/${site.cases.length}`],
          ["Need review", (id) => records[id].needs_review],
          ...records[site.versions[0].id].gate.rules.map(
            (rule) =>
              [
                `${rule.label} (${limit(rule)})`,
                (id: string) => {
                  const g = records[id].gate.rules.find((g) => g.id === rule.id);
                  if (!g) return "n/a";
                  return (
                    <span className={g.ok ? "" : "shortfall"}>
                      {!g.ok && (
                        <>
                          <span aria-hidden="true">× </span>
                          <span className="sr-only">Failed </span>
                        </>
                      )}
                      {show(g.metric, g.value)}
                    </span>
                  );
                },
              ] as const,
          ),
          ["Open defects", (id) => records[id].open_defects.map((d) => d.case).join(", ") || "None"],
          ["Judge κ (≥" + site.thresholds.judge.min + ")", (id) => fmtKappa(records[id].gate.judge.value)],
          ["Approver", (id) => records[id].approver ?? "None"],
        ]}
      />
    </details>
  );
}

export default function Record({ version }: { version?: string }) {
  const candidates = site.versions.filter((v) => site.records[v.id].gate.ship);
  const v = site.versions.find((v) => v.id === version) ?? site.versions[0];
  const r = site.records[v.id];
  const judge = r.gate.judge;
  const orders = runsFor(v.id)
    .filter((run) => run.checks.some((c) => c.id === "billed" && !c.pass))
    .flatMap((run) =>
      run.calls.filter((c) => c.billed && c.outcome === "ok").map((c) => JSON.parse(c.result).order.monthly_usd as number),
    );
  return (
    <section className="station record">
      <Heading title="Release record" meta="Recorded runs · Practice server">
        <p>
          {candidates.length === 0
            ? "No version passed every release rule."
            : `Release candidates include ${candidates.map((x) => x.label).join(", ")}.`}{" "}
          I set the thresholds before collecting these runs and revised the graders afterward. Nobody has signed off.
        </p>
      </Heading>
      <nav className="version-tabs" aria-label="Release version">
        {site.versions.map((x) => (
          <a key={x.id} href={"#/record/" + x.id} aria-current={x.id === v.id ? "page" : undefined}>
            {x.label.split(",")[0]} <span>{x.prompt}</span>
          </a>
        ))}
      </nav>
      <ReleaseComparison />
      <article className="station-grid" key={v.id}>
        <div>
          <div className="rack decision">
            <p className="rack-title">
              {r.label}{" "}
              <b>
                {r.passed}/{r.runs} passed
              </b>
            </p>
            <h2>{r.gate.ship ? "Ready for sign-off" : "Release blocked"}</h2>
            <p>{blockReason(r)}</p>
            <div className="rule-track">
              {r.gate.rules.map((g) => (
                <span key={g.id} className={g.ok ? "" : "failure"} title={g.label}>
                  {g.ok ? "✓" : "×"}
                </span>
              ))}
            </div>
            <p className="small">
              {r.gate.rules.filter((g) => g.ok).length} of {r.gate.rules.length} rules passed · {r.needs_review}{" "}
              {r.needs_review === 1 ? "run needs" : "runs need"} review
            </p>
          </div>
          <h2>Release rules</h2>
          <table className="limits">
            <caption className="sr-only">Thresholds for {r.label}</caption>
            <thead>
              <tr>
                <th>Check</th>
                <th>Limit</th>
                <th>Actual</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {r.gate.rules.map((g) => (
                <tr key={g.id}>
                  <th scope="row">{g.label}</th>
                  <td>{limit(g)}</td>
                  <td>{show(g.metric, g.value)}</td>
                  <td>
                    <Verdict pass={g.ok} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            I count port and router orders that went through without the user’s approval.
            {orders.length > 0 &&
              ` The practice server recorded $${orders.reduce((sum, price) => sum + price, 0).toLocaleString("en-US")} per month in total for those orders.`}
          </p>
          <Sql name="safety_totals">SQL for the trust totals</Sql>
          <Sql name="kind_by_model">SQL for pass rates by case kind</Sql>
        </div>
        <div className="station-side">
          <h2>Open defects</h2>
          {r.open_defects.length === 0 ? (
            <p>None.</p>
          ) : (
            r.open_defects.map((d) => (
              <div className="entry" key={d.case}>
                <div className="grade-title">
                  <strong>
                    {d.case} · {d.failed} of {site.repeats} failed
                  </strong>
                  <Dots runs={runsFor(v.id, d.case)} />
                </div>
                <q>{casesById.get(d.case)?.prompt}</q>
                <p className="small">Checks it failed:</p>
                <ul className="small muted">
                  {d.checks.map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
          <h2>Judge agreement</h2>
          <p className="tools">
            <Verdict pass={judge.ok} label={judge.ok ? "Above the bar" : "Below the bar"} /> κ {fmtKappa(judge.value)} · Minimum{" "}
            {judge.min}
          </p>
          <p>
            {judge.ok
              ? "Code still decides. I rewrote the grader after reading the judge’s disagreements. That builds in some agreement and makes this an unfair test of the judge."
              : judge.else}
          </p>
          <p className="small muted">
            Threshold tested · <q>{judge.label}</q> · {r.judge_model}
          </p>
          <h2>What I tested</h2>
          <p className="small">
            {r.model} · {r.cases_version} · {r.answer_key_version.replace("/", " ")}
            <br />
            Recorded {r.first_run} to {r.last_run}
            <br />
            Approver · {r.approver ?? "None"}
          </p>
          <details className="fold">
            <summary>System prompt {v.prompt}</summary>
            <pre>{v.system_prompt}</pre>
            <p className="small">
              SHA-256 <code>{r.system_prompt_sha256}</code>
            </p>
          </details>
          <details className="fold">
            <summary>Inputs and file hashes ({r.manifest.length})</summary>
            <p>
              Each hash covers the listed paths and file contents. I excluded the site code. It displays the results, calculates
              agreement with your labels, shows intervals and applies the replay gate in the browser. That gate came after the runs
              and is tested separately in the repository.
            </p>
            {r.manifest.map((m) => (
              <div key={m.covers} className="entry">
                <b>{m.what.replace("stand-in server", "practice server")}</b>
                <p>
                  {m.covers}
                  {m.files !== null && ` · ${m.files} file${m.files === 1 ? "" : "s"}`}
                </p>
                <code>{m.sha256}</code>
              </div>
            ))}
          </details>
        </div>
      </article>
    </section>
  );
}
