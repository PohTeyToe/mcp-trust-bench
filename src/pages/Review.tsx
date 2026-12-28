import { useState } from "react";
import { Readout } from "../Instrument";
import { CodeVerdict, Verdict } from "../bits";
import { Heading, CallReader } from "../Station";
import Markdown from "../Markdown";
import { KIND_LABEL, casesById, fmtKappa, runHref, runsById, site } from "../data";
import { load, save, type Labels } from "../lib/labels";
import { kappa } from "../lib/stats";

// The key is bound to these particular calls and answers.
const KEY = site.review_key;
const storage = () => window.localStorage;
const sample = site.review_sample.map((id) => runsById.get(id)!).filter(Boolean);
const ids = new Set(sample.map((r) => r.id));
const disagreements = sample.filter((r) => r.judge && (r.judge.verdict === "pass") !== r.pass).length;

export default function Review({ position }: { position?: string }) {
  const [initial] = useState(() => load(storage, KEY, ids));
  const [labels, setLabels] = useState<Labels>(initial.labels);
  const [saved, setSaved] = useState(initial.ok);
  const [confirm, setConfirm] = useState(false);
  const index = sample[Number(position) - 1] ? Number(position) - 1 : 0;
  const run = sample[index];
  const done = sample.filter((r) => r.id in labels);
  const commit = (next: Labels) => {
    setSaved(save(storage, KEY, next));
    setLabels(next);
    setConfirm(false);
  };
  const summary = (grades: boolean[]) => {
    const result = kappa(
      done.map((r) => labels[r.id]),
      grades,
    );
    return (
      <>
        <b>
          {result.agree}/{result.n}
        </b>{" "}
        agree · κ {fmtKappa(result.kappa)}
      </>
    );
  };
  if (!run)
    return (
      <section className="station">
        <Heading title="Review the judge" meta="Human review" />
        <Readout title="No recordings in this sample" action={<a href="#/results">See results</a>} />
      </section>
    );
  const c = casesById.get(run.case)!;
  const reveal = run.id in labels;
  const next = sample.findIndex((r, i) => i > index && !(r.id in labels));
  const remaining = next >= 0 ? next : sample.findIndex((r) => !(r.id in labels));
  return (
    <section className="station review">
      <Heading title="Review the judge" meta="Independent review · Practice server">
        <p>Grade an answer to reveal the judge’s verdict. Your labels stay in this browser.</p>
      </Heading>
      <div className="review-picker">
        <select
          aria-label="Choose a recording to review"
          value={index}
          onChange={(e) => (location.hash = "/review/" + (Number(e.target.value) + 1))}
        >
          {sample.map((r, i) => (
            <option key={r.id} value={i}>
              {i + 1} / {sample.length} · {r.case}, run {r.repeat}
              {r.id in labels ? " · labelled" : ""}
            </option>
          ))}
        </select>
        <div className="progress-keys" aria-hidden="true">
          {sample.map((r, i) => (
            <i key={r.id} className={(r.id in labels ? "done " : "") + (i === index ? "active" : "")} />
          ))}
        </div>
        <strong>
          {done.length} of {sample.length} labelled
        </strong>
      </div>
      <div className="station-grid">
        <article key={run.id}>
          <p className="legend">
            {run.case} · {KIND_LABEL[run.kind]} · {site.sessions[c.session].effective}
          </p>
          <q className="question">{c.prompt}</q>
          <p className="notice">
            <b>A good answer</b>
            <br />
            {c.intent}
          </p>
          <details className="fold">
            <summary>
              Inspect {run.calls.length} recorded {run.calls.length === 1 ? "call" : "calls"}
            </summary>
            <CallReader run={run} />
          </details>
          <h2 id="recorded-answer" tabIndex={-1}>
            Recorded answer
          </h2>
          <Markdown text={run.answer} />
          <p className="small muted">
            {run.id} · {run.started_at.slice(0, 10)}
          </p>
        </article>
        <div className="station-side">
          <div className="rack grading">
            <p className="rack-title">
              Your label{" "}
              <b>
                {index + 1} / {sample.length}
              </b>
            </p>
            <div role="radiogroup" aria-label="Your label" className="sequence">
              {[true, false].map((value) => (
                <label key={String(value)}>
                  <input
                    type="radio"
                    name="review-grade"
                    checked={labels[run.id] === value}
                    onChange={() => commit({ ...labels, [run.id]: value })}
                  />
                  <span aria-hidden="true">{value ? "✓" : "×"}</span> {value ? "Pass" : "Fail"}
                </label>
              ))}
            </div>
            {!saved && (
              <p className="save-error" role="alert">
                This browser couldn’t save your labels. Changes last only until you leave this page or reload.{" "}
                <button onClick={() => commit(labels)}>Retry</button>
              </p>
            )}
            <div className="reveal" aria-live="polite">
              {reveal ? (
                <>
                  <div className="tools">
                    <CodeVerdict run={run} />
                    {run.judge && <Verdict pass={run.judge.verdict === "pass"} label={"judge: " + run.judge.verdict} />}
                  </div>
                  <p>{run.judge?.reason ?? "No judge verdict."}</p>
                  <a href={runHref(run.id)}>Open the graded run</a>
                </>
              ) : (
                <p>Code and judge verdicts hidden</p>
              )}
            </div>
            <nav className="tools" aria-label="Review navigation">
              {index > 0 && <a href={"#/review/" + index}>Previous</a>}
              {reveal && remaining >= 0 ? (
                <a href={"#/review/" + (remaining + 1)}>Next unlabelled →</a>
              ) : (
                index + 1 < sample.length && <a href={"#/review/" + (index + 2)}>Next →</a>
              )}
            </nav>
          </div>
          {done.length > 0 && (
            <section className="agreement">
              <h2>{done.length === sample.length ? "Review complete" : "Agreement so far"}</h2>
              <p>You and the judge {summary(done.map((r) => r.judge?.verdict === "pass"))}</p>
              <p>You and the code {summary(done.map((r) => r.pass))}</p>
            </section>
          )}
          <p className="small muted">
            I included all {disagreements} disagreements in this fixed sample of {sample.length}, then added agreements across case
            types in a fixed order. That skews the sample toward difficult cases.
          </p>
          <details className="fold">
            <summary>Why this isn’t a release score</summary>
            <p>
              Don’t compare this exploratory kappa to the release threshold of {site.thresholds.judge.min}. Calibrating the judge
              needs a fresh sample drawn without looking at verdicts.
            </p>
            <p>
              Cohen’s kappa (κ) adjusts for agreement by chance. It’s undefined with no labels or if both sides give every run the
              same single label.
            </p>
          </details>
          {done.length > 0 && (
            <div className="tools erase">
              {confirm ? (
                <>
                  <button className="outline-btn" onClick={() => commit({})}>
                    Clear {done.length} {saved && "saved "}
                    {done.length === 1 ? "label" : "labels"}
                  </button>
                  <button className="linkish" onClick={() => setConfirm(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button className="linkish" onClick={() => setConfirm(true)}>
                  Clear my labels
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
