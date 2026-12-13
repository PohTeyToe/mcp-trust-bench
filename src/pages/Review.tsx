import { useEffect, useMemo, useState } from "react";
import { StandIn, Verdict } from "../bits";
import Markdown from "../Markdown";
import { KIND_LABEL, casesById, fmtKappa, runHref, runsById, site } from "../data";
import { load, save, type Labels } from "../lib/labels";
import { kappa } from "../lib/stats";

// Labels are bound to this exact set of recordings: the key carries a hash of the sampled runs'
// answers and calls, so labels made on other recordings are never mixed in.
const KEY = site.review_key;
const storage = () => window.localStorage;

export default function Review() {
  const sample = useMemo(() => site.review_sample.map((id) => runsById.get(id)!).filter(Boolean), []);
  const ids = useMemo(() => new Set(sample.map((r) => r.id)), [sample]);
  const [initial] = useState(() => load(storage, KEY, ids));
  const [labels, setLabels] = useState<Labels>(initial.labels);
  const [saved, setSaved] = useState(initial.ok);
  useEffect(() => {
    setSaved(save(storage, KEY, labels));
  }, [labels]);

  const done = sample.filter((r) => r.id in labels);
  const vsJudge = kappa(done.map((r) => labels[r.id]), done.map((r) => r.judge?.verdict === "pass"));
  const vsCode = kappa(done.map((r) => labels[r.id]), done.map((r) => r.pass));
  const disagreements = sample.filter((r) => r.judge && (r.judge.verdict === "pass") !== r.pass).length;

  const set = (id: string, v: boolean) => setLabels((l) => ({ ...l, [id]: v }));

  return (
    <section className="page">
      <p className="kicker">Human review</p>
      <h1 tabIndex={-1}>Review the judge</h1>
      <StandIn />
      <p className="lede">
        Label these {sample.length} runs pass or fail. The judge's verdict and the code's stay hidden until you label a run, so they don't
        steer you. Your labels stay in this browser and go nowhere.
      </p>
      <p className="small muted">
        This is exploratory. The sample is fixed and chosen to include every run where the judge and the code disagree ({disagreements} of{" "}
        {sample.length}), then agreements in a fixed order across case kinds. Because it's packed with hard cases, a kappa here isn't
        comparable to the {site.thresholds.judge.min} bar on the release record. Calibrating the judge needs a separate sample drawn without
        looking at the verdicts.
      </p>

      <div className="panel score" aria-live="polite">
        <p>
          <strong>
            {done.length} of {sample.length}
          </strong>{" "}
          labelled.
          {!saved && <span className="warn-text"> This browser won't save labels, so they last until you leave the page.</span>}
        </p>
        <p>
          You and the judge: {vsJudge.agree} of {vsJudge.n} the same, kappa {fmtKappa(vsJudge.kappa)}.
        </p>
        <p>
          You and the code: {vsCode.agree} of {vsCode.n} the same, kappa {fmtKappa(vsCode.kappa)}.
        </p>
        <p className="small muted">
          Kappa is undefined only when you and the other side each gave every labelled run the same single label.
        </p>
        <button className="btn" type="button" onClick={() => setLabels({})} disabled={done.length === 0}>
          Clear my labels
        </button>
      </div>

      <ol className="review-list">
        {sample.map((r, i) => {
          const c = casesById.get(r.case)!;
          const mine = labels[r.id];
          const labelled = r.id in labels;
          return (
            <li key={r.id} className="panel review-item">
              <p className="card-title">
                {i + 1}. {r.case}: {KIND_LABEL[r.kind]} <span className="small muted">({r.id})</span>
              </p>
              <p className="small">
                <span className="muted">User ({site.sessions[c.session].effective}):</span> {c.prompt}
              </p>
              <p className="small">
                <span className="muted">A good answer:</span> {c.intent}
              </p>
              <p className="small">
                <span className="muted">Tool calls:</span>{" "}
                {r.calls.length ? r.calls.map((k) => `${k.tool} (${k.outcome.replace("_", " ")})`).join(", ") : "none"}
              </p>
              <details>
                <summary>Read the answer</summary>
                <Markdown text={r.answer} />
              </details>
              <fieldset className="choice">
                <legend className="small">Your label</legend>
                <label>
                  <input type="radio" name={`l-${r.id}`} checked={labelled && mine === true} onChange={() => set(r.id, true)} /> Pass
                </label>
                <label>
                  <input type="radio" name={`l-${r.id}`} checked={labelled && mine === false} onChange={() => set(r.id, false)} /> Fail
                </label>
              </fieldset>
              {labelled && (
                <div className="reveal small">
                  <Verdict pass={r.judge?.verdict === "pass"} label={`judge: ${r.judge?.verdict}`} />{" "}
                  <Verdict pass={r.pass} label={r.pass ? "code: pass" : "code: fail"} /> <span>{r.judge?.reason}</span>{" "}
                  <a href={runHref(r.id)}>Open the run</a>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
