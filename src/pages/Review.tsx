import { useEffect, useMemo, useState } from "react";
import { Verdict } from "../bits";
import { KIND_LABEL, casesById, fmtKappa, runHref, runsById, site } from "../data";
import { kappa } from "../lib/stats";

const KEY = "fabric-trust-bench:review:v1";

function load(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export default function Review() {
  const [labels, setLabels] = useState<Record<string, boolean>>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(labels));
  }, [labels]);

  const sample = site.review_sample.map((id) => runsById.get(id)!).filter(Boolean);
  const done = sample.filter((r) => r.id in labels);
  const vsJudge = useMemo(() => kappa(done.map((r) => labels[r.id]), done.map((r) => r.judge?.verdict === "pass")), [labels]);
  const vsCode = useMemo(() => kappa(done.map((r) => labels[r.id]), done.map((r) => r.pass)), [labels]);
  const kmin = site.thresholds.judge.min;
  const disagreements = sample.filter((r) => r.judge && (r.judge.verdict === "pass") !== r.pass).length;

  const set = (id: string, v: boolean) => setLabels((l) => ({ ...l, [id]: v }));

  return (
    <section className="page">
      <p className="kicker">Human review</p>
      <h1 tabIndex={-1}>Review the judge</h1>
      <p className="lede">
        Label these {sample.length} runs pass or fail. The judge's verdict and the code's stay hidden until you label a run, so they don't
        steer you. Agreement updates as you go. Your labels stay in this browser and go nowhere.
      </p>
      <p className="small muted">
        The sample is fixed: all {disagreements} runs where the judge and the code disagree, then agreements picked in a fixed order across
        case kinds. The bar for trusting the judge, written before any run: kappa {kmin} or more.
      </p>

      <div className="panel score" aria-live="polite">
        <p>
          <strong>
            {done.length} of {sample.length}
          </strong>{" "}
          labelled.
        </p>
        <p>
          You and the judge: {vsJudge.agree} of {vsJudge.n} the same, kappa {fmtKappa(vsJudge.kappa)}
          {vsJudge.kappa != null && vsJudge.n >= 5 && (vsJudge.kappa >= kmin ? " (meets the bar)" : " (under the bar)")}.
        </p>
        <p>
          You and the code: {vsCode.agree} of {vsCode.n} the same, kappa {fmtKappa(vsCode.kappa)}.
        </p>
        <p className="small muted">Kappa is undefined until both sides have used both labels.</p>
        {done.length > 0 && (
          <button className="btn" type="button" onClick={() => setLabels({})}>
            Clear my labels
          </button>
        )}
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
                <div className="answer">{r.answer}</div>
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
