import { Hash, Sql, Verdict } from "../bits";
import { fmtKappa, pct, runHref, runsFor, site } from "../data";

function show(metric: string, v: number): string {
  return metric.includes("rate") ? pct(v, 1) : String(v);
}

export default function Record() {
  const candidates = site.versions.filter((v) => site.records[v.id].gate.ship);
  return (
    <section className="page">
      <p className="kicker">One record per version tested</p>
      <h1 tabIndex={-1}>Release records</h1>
      <p className="lede">
        Each record ties the results to the exact model, prompt, tool table, case set and server code that were tested, with the gate's verdict
        against rules written before any run.{" "}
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
              <dt>Tool table</dt>
              <dd>
                <Hash value={r.tool_table_sha256} />
              </dd>
              <dt>Case set</dt>
              <dd>
                {r.cases_version} <Hash value={r.cases_sha256} />
              </dd>
              <dt>Stand-in server</dt>
              <dd>
                core <Hash value={r.stub_core_sha256} />, data <Hash value={r.stub_world_sha256} />
              </dd>
              <dt>Judge</dt>
              <dd>
                <code>{r.judge_model}</code>
              </dd>
              <dt>Runs</dt>
              <dd>
                {r.passed} of {r.runs} pass, recorded {r.first_run} to {r.last_run}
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
                  {r.gate.rules.map((g) => (
                    <tr key={g.id}>
                      <th scope="row">{g.label}</th>
                      <td>{g.max != null ? `at most ${show(g.metric, g.max)}` : `at least ${show(g.metric, g.min!)}`}</td>
                      <td>{show(g.metric, g.value)}</td>
                      <td>
                        <Verdict pass={g.ok} label={g.ok ? "pass" : "fail"} />
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">{r.gate.judge.label}</th>
                    <td>kappa at least {r.gate.judge.min}</td>
                    <td>{fmtKappa(r.gate.judge.value)}</td>
                    <td>
                      <Verdict pass={r.gate.judge.ok} label={r.gate.judge.ok ? "yes" : "no"} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {!r.gate.judge.ok && <p className="small muted">{r.gate.judge.else}</p>}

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
