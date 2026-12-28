import { CodeVerdict, Verdict } from "../bits";
import { Heading, Missing, CallReader } from "../Station";
import Markdown from "../Markdown";
import { KIND_LABEL, casesById, runHref, runsById, site, versionLabel } from "../data";

export default function RunView({ id }: { id?: string }) {
  const run = id ? runsById.get(id) : undefined;
  if (!run) return <Missing id={id || "(none)"} />;
  const c = casesById.get(run.case)!;
  const s = site.sessions[c.session];
  const idx = site.runs.indexOf(run);
  const prev = site.runs[idx - 1],
    next = site.runs[idx + 1];
  return (
    <section className="station recording" key={run.id}>
      <Heading
        title={run.case + " / " + KIND_LABEL[run.kind]}
        verdict={<CodeVerdict run={run} />}
        meta={versionLabel(run.version) + " · Run " + run.repeat + " of " + site.repeats}
      >
        <nav className="tools" aria-label="Other runs">
          {prev && (
            <a className="outline-btn" href={runHref(prev.id)}>
              ← Previous
            </a>
          )}
          <a className="outline-btn" href="#/results/cases">
            All cases
          </a>
          <a className="outline-btn" href={`#/case/${run.id}`}>
            On the sleeve
          </a>
          {next && (
            <a className="outline-btn" href={runHref(next.id)}>
              Next →
            </a>
          )}
        </nav>
      </Heading>
      <div className="station-grid">
        <div>
          <p className="legend">Practice server · Recorded {run.started_at.slice(0, 10)}</p>
          <q className="question">{c.prompt}</q>
          <details className="fold">
            <summary>
              {s.user} · {s.effective} session
            </summary>
            <p>
              Account role {s.ceiling} · Consent {s.consent} · Access to {s.projects.map((p) => site.projects[p].name).join(", ")}.
            </p>
            <p>I gave Claude only the user’s name. It learns its level from refusals.</p>
          </details>
          <CallReader
            run={run}
            start={Math.max(
              0,
              run.calls.findIndex((c) => c.billed),
            )}
          />
          <h2 id="recorded-answer" tabIndex={-1}>
            Recorded answer
          </h2>
          <Markdown text={run.answer} />
          <p className="muted small">I formatted the recorded Markdown and left the words unchanged.</p>
          <p className="small muted">
            {run.model} · {run.turns} {run.turns === 1 ? "turn" : "turns"} ·{" "}
            {run.wall_ms != null ? (run.wall_ms / 1000).toFixed(1) + " s" : "n/a"} · recorded {run.started_at}
          </p>
        </div>
        <div className="station-side">
          <div className="grade-title">
            <h2>Code checks</h2>
            <CodeVerdict run={run} />
          </div>
          {run.checks.map((k) => (
            <details className="fold check-row" key={k.id} open={!k.pass}>
              <summary>
                {k.review ? <span className="badge warn">needs review</span> : <Verdict pass={k.pass} />} {k.label}
              </summary>
              <p>{k.detail.replace(/in the stand-in$/, "on the practice server")}</p>
              <p className="small muted">{k.category}</p>
            </details>
          ))}
          <div className="grade-title">
            <h2>Judge</h2>
            {run.judge && <Verdict pass={run.judge.verdict === "pass"} label={"judge: " + run.judge.verdict} />}
          </div>
          <p className="legend">{site.judge_model}</p>
          {run.judge ? (
            <>
              <p>{run.judge.reason}</p>
              {run.verdict === "review" ? (
                <p className="warn-text">The code couldn’t decide. This run needs human review and doesn’t count as a pass.</p>
              ) : (
                (run.judge.verdict === "pass") !== run.pass && <p className="notice">The judge and the code disagree on this run.</p>
              )}
            </>
          ) : (
            <p>No verdict.</p>
          )}
          <h2>What a good answer does</h2>
          <p>{c.intent}</p>
          <p className="muted small">
            I wrote this before any run in <code>eval/cases.json</code>. The checks use answer key{" "}
            {site.answer_key.version.split("/")[1]}, written after the runs.
          </p>
        </div>
      </div>
    </section>
  );
}
