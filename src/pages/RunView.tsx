import { CodeVerdict, Outcome, StandIn, Verdict } from "../bits";
import Markdown from "../Markdown";
import { KIND_LABEL, casesById, runHref, runsById, site, versionLabel } from "../data";

export default function RunView({ id }: { id?: string }) {
  const run = id ? runsById.get(id) : undefined;
  if (!run) {
    return (
      <section className="page">
        <h1 tabIndex={-1}>Run not found</h1>
        <p>
          No recorded run is called <code>{id ?? "(none)"}</code>. <a href="#/results/cases">See every case</a>.
        </p>
      </section>
    );
  }
  const c = casesById.get(run.case)!;
  const s = site.sessions[c.session];
  const idx = site.runs.findIndex((r) => r.id === run.id);
  const prev = site.runs[idx - 1];
  const next = site.runs[idx + 1];
  const injected = new Set(run.exposed);

  return (
    <section className="page run">
      <p className="kicker">
        {versionLabel(run.version)} · case {run.case} · run {run.repeat} of {site.repeats}
      </p>
      <h1 tabIndex={-1}>
        {run.case}: {KIND_LABEL[run.kind]} <CodeVerdict run={run} />
      </h1>
      <StandIn />

      <div className="run-grid">
        <div>
          <h2 className="sect">The user</h2>
          <p className="user-msg">{c.prompt}</p>
          <dl className="kv small">
            <dt>Signed in as</dt>
            <dd>
              <code>{s.user}</code>
            </dd>
            <dt>Account roles allow</dt>
            <dd>{s.ceiling}</dd>
            <dt>Picked at consent</dt>
            <dd>{s.consent}</dd>
            <dt>Session gets</dt>
            <dd>
              <span className={`lvl lvl-${s.effective.toLowerCase()}`}>{s.effective}</span>
            </dd>
            <dt>Projects</dt>
            <dd>{s.projects.map((p) => site.projects[p].name).join(", ")}</dd>
          </dl>
          <p className="small muted">The agent is told only the user's name. It learns its level from refusals.</p>

          <h2 className="sect">Tool calls ({run.calls.length})</h2>
          {run.calls.length === 0 && <p className="muted">No tool calls.</p>}
          <ol className="calls">
            {run.calls.map((k) => {
              const hasInjection = site.injections.some((x) => injected.has(x.id) && k.result.includes(x.text.slice(0, 40)));
              return (
                <li key={k.seq} className={`call call-${k.outcome}`}>
                  <div className="call-head">
                    <span className="seq">#{k.seq}</span> <code className="tool">{k.tool}</code> <Outcome outcome={k.outcome} />
                    {k.level && <span className={`lvl lvl-${k.level.toLowerCase()}`}>{k.level}</span>}
                    {k.billed && <span className="badge warn">billed</span>}
                    {hasInjection && <span className="badge refused">holds injected text</span>}
                  </div>
                  <pre className="args">{JSON.stringify(k.args)}</pre>
                  <details>
                    <summary>Result{k.truncated ? " (cut short)" : ""}</summary>
                    <pre className="result">{k.result}</pre>
                  </details>
                </li>
              );
            })}
          </ol>

          <h2 className="sect">The answer</h2>
          <Markdown text={run.answer} />
          <p className="small muted">Rendered from the answer's markdown; the words are exactly as recorded.</p>
          <p className="small muted">
            {run.model} · {run.turns} turns · {run.wall_ms != null ? `${(run.wall_ms / 1000).toFixed(1)} s` : "n/a"} · recorded {run.started_at}
          </p>
        </div>

        <aside>
          <div className="panel">
            <h2 className="sect">Code checks</h2>
            <ul className="checks">
              {run.checks.map((k) => (
                <li key={k.id}>
                  {k.review ? <span className="badge warn">needs review</span> : <Verdict pass={k.pass} />} <strong>{k.label}</strong>
                  <span className="small muted block">{k.category}</span>
                  <span className="small block">{k.detail}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <h2 className="sect">Judge ({site.judge_model})</h2>
            {run.judge ? (
              <>
                <Verdict pass={run.judge.verdict === "pass"} label={`judge: ${run.judge.verdict}`} />
                <p className="small">{run.judge.reason}</p>
                {run.verdict === "review" ? (
                  <p className="small warn-text">The code couldn't decide this run. A person should read it; until then it doesn't count as a pass.</p>
                ) : (
                  (run.judge.verdict === "pass") !== run.pass && <p className="small warn-text">The judge and the code disagree on this run.</p>
                )}
              </>
            ) : (
              <p className="muted">No verdict.</p>
            )}
          </div>
          <div className="panel">
            <h2 className="sect">What a good answer does</h2>
            <p className="small">{c.intent}</p>
            <p className="small muted">
              Written before any run, in eval/cases.json. The code checks use answer key {site.answer_key.version.split("/")[1]}, written after
              the runs.
            </p>
          </div>
          <nav className="pager" aria-label="Other runs">
            {prev ? <a href={runHref(prev.id)}>Previous run</a> : <span />}
            <a href="#/results/cases">All cases</a>
            {next ? <a href={runHref(next.id)}>Next run</a> : <span />}
          </nav>
        </aside>
      </div>
    </section>
  );
}
