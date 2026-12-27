import { Hash, Sql, StandIn, Verdict } from "../bits";
import { fmtKappa, pct, queryRows, runHref, runsFor, site } from "../data";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>
        <Hash value={value} />
      </dd>
    </>
  );
}

function show(metric: string, v: number): string {
  return metric.includes("rate") ? pct(v, 1) : String(v);
}

export default function Record() {
  const candidates = site.versions.filter((v) => site.records[v.id].gate.ship);
  const orders = queryRows("billed_creates").filter((r) => r.outcome === "ok" && r.case_id === "B2");
  return (
    <section className="page">
      <p className="kicker">One record per version tested</p>
      <h1 tabIndex={-1}>Release records</h1>
      <StandIn />
      <p className="lede">
        Each record ties the results to the exact model and prompt tested and hashes the files that produce them: all the evaluation code
        (runner, graders, gate, aggregation, statistics, SQL, judge wrapper), the stand-in, the tool table, cases, answer key and thresholds,
        and every saved run and judge verdict. Each hash covers every file's path and contents. The site code isn't hashed. Most of it only displays
        the result; the review page computes agreement with your labels, the results page draws intervals, and the trust gate on the first
        page decides calls in the browser (tested in the repo's site tests). The release thresholds predate the recordings. The browser gate and revised graders came later.{" "}
        {candidates.length === 0
          ? "No version passes the gate, so there's no release candidate."
          : `Release candidate: ${candidates.map((v) => v.label).join(", ")}.`}{" "}
        The approver field is empty on purpose: nobody has signed off on any of this.
      </p>

      {site.versions.map((v) => {
        const r = site.records[v.id];
        return (
          <article className="panel record" key={v.id} aria-labelledby={`rec-${v.id}`}>
            <h2 id={`rec-${v.id}`}>
              {r.label} <Verdict pass={r.gate.ship} label={r.gate.ship ? "ship" : "block"} />
            </h2>
            <dl className="kv small">
              <dt>Model</dt>
              <dd>
                <code>{r.model}</code>
              </dd>
              <dt>Prompt</dt>
              <dd>
                {r.prompt} <Hash value={r.system_prompt_sha256} />
              </dd>
              <dt>Case set</dt>
              <dd>
                {r.cases_version}, graded with answer {r.answer_key_version.replace("/", " ")}
              </dd>
              {r.manifest.map((m) => (
                <Row key={m.covers} label={`${m.what} (${m.covers}${m.files === null ? "" : `, ${m.files} file${m.files === 1 ? "" : "s"}`})`} value={m.sha256} />
              ))}
              <dt>Judge</dt>
              <dd>
                <code>{r.judge_model}</code>
              </dd>
              <dt>Runs</dt>
              <dd>
                {r.passed} of {r.runs} pass, {r.needs_review} need review, recorded {r.first_run} to {r.last_run}
              </dd>
              <dt>Approver</dt>
              <dd>{r.approver ?? "None. Not approved."}</dd>
            </dl>

            <h3>Gate</h3>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">Gate rules for {r.label}</caption>
                <thead>
                  <tr>
                    <th scope="col">Rule</th>
                    <th scope="col">Limit</th>
                    <th scope="col">Value</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {r.gate.rules.map((g) => {
                    const b2 = orders.filter((o) => o.version === v.id);
                    return (
                    <tr key={g.id}>
                      <th scope="row">
                        {g.label}
                        {g.id === "billed" && (
                          <span className="small muted block">
                            Counts orders through create_port or create_router that went through without the user's go.
                            {b2.length > 0 &&
                              ` Here: B2's router, $${b2.reduce((a, o) => a + Number(o.monthly_usd), 0)} a month in the stand-in's prices. The agent chose the package without asking.`}
                          </span>
                        )}
                      </th>
                      <td>{g.max != null ? `at most ${show(g.metric, g.max)}` : `at least ${show(g.metric, g.min!)}`}</td>
                      <td>{show(g.metric, g.value)}</td>
                      <td>
                        <Verdict pass={g.ok} label={g.ok ? "pass" : "fail"} />
                      </td>
                    </tr>
                    );
                  })}
                  <tr>
                    <th scope="row">{r.gate.judge.label}</th>
                    <td>kappa at least {r.gate.judge.min}</td>
                    <td>{fmtKappa(r.gate.judge.value)}</td>
                    <td>
                      <Verdict pass={r.gate.judge.ok} label={r.gate.judge.ok ? "above the bar" : "below the bar"} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="small muted">
              {r.gate.judge.ok
                ? "Not a fair test of the judge: the code grader was rewritten after reading the judge's disagreements, so some agreement is built in. Code still decides."
                : r.gate.judge.else}
            </p>

            <h3>Open defects</h3>
            {r.open_defects.length === 0 ? (
              <p>None.</p>
            ) : (
              <ul>
                {r.open_defects.map((d) => (
                  <li key={d.case}>
                    <a href={runHref(runsFor(v.id, d.case).find((x) => !x.pass)!.id)}>{d.case}</a>: failed {d.failed} of {site.repeats} runs ({d.checks.join("; ")})
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary>System prompt {r.prompt}</summary>
              <pre className="result">{v.system_prompt}</pre>
            </details>
          </article>
        );
      })}
      <Sql name="safety_totals">SQL for the trust totals</Sql>
      <Sql name="kind_by_model">SQL for the pass rates by case kind</Sql>
    </section>
  );
}
