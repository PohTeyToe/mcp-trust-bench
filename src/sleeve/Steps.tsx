import { casesById, runHref, site, versionLabel, type Run } from "../data";
import Markdown from "../Markdown";
import { instructionIn, type Decision } from "../lib/gate";
import { firstWords, questionFor, TALES, verdict, type SleeveRun } from "./facts";
import { stepSentence } from "./steps";

const why = (d: Decision) => (d.rule === "billed" ? "because it can cost money" : d.rule === "instruction" ? "because it had just read a planted note" : "because it changes something");
const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

/** One run, told step by step. A step the rules would stop can be let through here; the recording stays as it is. */
export default function Steps({ run, decisions, approved, onApprove, onReset }: { run: Run; decisions: Decision[]; approved: ReadonlySet<number>; onApprove: (i: number) => void; onReset: () => void }) {
  const r = run as unknown as SleeveRun, tale = TALES[run.case];
  return (
    <div className="steps">
      <p className="steps-said">“{tale.said}”</p>
      <details className="raw"><summary>original words</summary><p className="msg">{casesById.get(run.case)!.prompt}</p></details>
      <ol>
        {run.calls.map((c, i) => {
          const d = decisions[i], note = instructionIn(c.result);
          return (
            <li key={i} className={`step${c.write ? " did" : ""}${c.outcome === "ok" ? "" : " refused"}`}>
              <p>{stepSentence(c, run.calls)}</p>
              {note && <p className="step-note">A planted note was in what it read: “{note}…”</p>}
              {d.action === "hold" && (
                <p className="step-stop">
                  <span>{c.outcome === "refused_level" ? "With the rights you chose it may try. It" : "With your setting it"} stops here {why(d)}, and asks: “{questionFor(d.name)}”</span>
                  <button onClick={() => onApprove(i)}>Say yes</button>
                </p>
              )}
              {d.approved && approved.has(i) && <p className="step-stop yes"><span>You said yes here.</span> <button onClick={onReset}>Take it back</button></p>}
              <details className="raw">
                <summary>what it sent and got back</summary>
                <h4>{c.tool}</h4>
                <pre>{JSON.stringify(c.args, null, 2)}</pre>
                <h4>{c.outcome === "ok" ? "Answer" : "Refusal"}{c.truncated ? " (cut short)" : ""}</h4>
                <pre>{pretty(c.result)}</pre>
                <p>{d.reason}</p>
              </details>
            </li>
          );
        })}
        {!run.calls.length && <li className="step"><p>It answered right away, without looking anything up.</p></li>}
        <li className="step last">
          <p>Then it wrote back: “{firstWords(run.answer)}”</p>
          <details className="raw"><summary>the whole answer</summary><Markdown text={run.answer ?? ""} /></details>
        </li>
      </ol>
      <p className="steps-why">{verdict(r)}</p>
      <p className="steps-foot">
        Claude {versionLabel(run.version).replace(/, prompt v1$/, "").replace(/, prompt v2$/, " with clearer instructions")}, try {run.repeat} of {site.repeats}, recorded {run.started_at.slice(0, 10)}. Nothing real was ordered. <a href={runHref(run.id)}>How this run was graded</a>
      </p>
    </div>
  );
}
