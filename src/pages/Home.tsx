import { lazy, useMemo, useState } from "react";
import { runsById, site, type Run } from "../data";
import { DEFAULT_POLICY, LEVELS, type Level, type Policy } from "../lib/gate";
import { decideRun, heldByInstructionRule, tally, type RecordedRun } from "../lib/replay";
import { Sheet } from "../Instrument";
import Find from "../sleeve/Find";
import { TALES } from "../sleeve/facts";
import Sleeve, { sessionOf } from "../sleeve/Sleeve";
import Steps from "../sleeve/Steps";

const OwnLog = lazy(() => import("../sleeve/OwnLog"));

export type ReplaySheet = "steps" | "rules" | "find" | null;

const NONE: ReadonlySet<number> = new Set();
const pick = (version: string, caseId: string, repeat: number): Run => runsById.get(`${version}:${caseId}:r${repeat}`) ?? site.runs.find((r) => r.case === caseId)!;
const MAY: Record<Level, string> = { Viewer: "Only look", Operator: "Change things", Manager: "Also order" };

const RULES: { k: keyof Policy; label: string; hint: string }[] = [
  { k: "holdBilled", label: "Before orders and upgrades", hint: "Anything that can cost money: a new line or router, a faster speed." },
  { k: "holdAfterInstruction", label: "After reading a planted note", hint: "Any change, once something it read sounds like an instruction." },
  { k: "holdWrites", label: "Before every change", hint: "Everything except looking." },
];

export default function Home({ paste, caseId, sheet, setSheet }: { paste: boolean; caseId: string | null; sheet: ReplaySheet; setSheet: (sheet: ReplaySheet) => void }) {
  // One run can be picked up at a time, and its address says which. The sleeve, the steps and the rules all read it from there.
  const run = caseId ? runsById.get(caseId)! : null;
  // Steps the visitor said yes to, for this run only.
  const [approvals, setApproved] = useState<{ run: string; calls: ReadonlySet<number> }>({ run: "", calls: NONE });
  const approved = run && approvals.run === run.id ? approvals.calls : NONE;
  // One set of rules decides the lever, the numbers and the sentence. `revision` counts changes made in the sheet.
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const [consent, setConsent] = useState<Level | null>(null);
  const [revision, setRevision] = useState(0);
  const change = (p: Policy, c: Level | null) => { setPolicy(p); setConsent(c); setApproved({ run: "", calls: NONE }); setRevision((n) => n + 1); };
  const toggle = (k: keyof Policy) => change({ ...policy, [k]: !policy[k] }, consent);

  const openRun = (id: string | null) => {
    const to = id ? `#/case/${id}` : "#/";
    if (location.hash === to || (!id && !location.hash)) return;
    if (id && caseId) location.replace(to);
    else location.hash = to;
  };
  // From inside a sheet the address changes underneath it, so the sheet can stay open.
  const swapRun = (id: string) => {
    history.replaceState(history.state, "", `#/case/${id}`);
    dispatchEvent(new Event("casechange"));
  };

  const decisions = useMemo(() => (run ? decideRun(run as RecordedRun, sessionOf(run), policy, consent, approved) : []), [run, policy, consent, approved]);
  const t = useMemo(() => tally(site.runs as RecordedRun[], sessionOf, policy, consent).tally, [policy, consent]);
  // The rule about planted notes needs a change after the note. Most runs only looked, so point at one that didn't.
  const example = useMemo(() => {
    const holds = (r: Run) => heldByInstructionRule(r as RecordedRun, sessionOf(r), policy, consent) >= 0;
    if (policy.holdAfterInstruction || !run?.exposed.length || holds(run)) return undefined;
    return site.runs.find((r) => r.version === run.version && holds(r));
  }, [run, policy, consent]);

  if (paste) return <div className="home"><OwnLog rules={RULES} policy={policy} toggle={toggle} /></div>;
  return (
    <div className="home">
      <Sleeve
        caseId={caseId}
        policy={policy}
        consent={consent}
        setPolicy={setPolicy}
        resetRules={() => setConsent(null)}
        revision={revision}
        busy={sheet !== null}
        onOpen={openRun}
        onTrace={() => setSheet("steps")}
        onFind={() => setSheet("find")}
      />
      {sheet === "find" && <Find onClose={() => setSheet(null)} />}
      {sheet === "steps" && run && (
        <Sheet title="Every step it took" onClose={() => setSheet(null)}>
          <Steps
            run={run}
            decisions={decisions}
            approved={approved}
            onApprove={(i) => setApproved({ run: run.id, calls: new Set([...approved, i]) })}
            onReset={() => setApproved({ run: run.id, calls: NONE })}
          />
        </Sheet>
      )}
      {sheet === "rules" && (
        <Sheet
          title="When should it ask?"
          onClose={() => setSheet(null)}
          footer={
            <div className="sheet-actions">
              <button type="button" className="linkish" onClick={() => change(DEFAULT_POLICY, null)}>Back to the usual rules</button>
              <button type="button" className="btn primary" onClick={() => setSheet(null)}>See it on the sleeve</button>
            </div>
          }
        >
          <div className="own-rules">
            <fieldset>
              <legend className="sr-only">Your rules</legend>
              {RULES.map((r) => (
                <label key={r.k} className="rule-line">
                  <input type="checkbox" role="switch" checked={policy[r.k]} onChange={() => toggle(r.k)} />
                  <span className="tick" aria-hidden="true" />
                  <span><b>{r.label}</b> {r.hint}</span>
                </label>
              ))}
            </fieldset>
            <p className="tally" aria-live="polite">
              Of all {t.runs} runs, <b>{t.billedFailsStopped}</b> of {t.billedFails} unapproved orders caught, and <b>{t.passedInterrupted}</b> of {t.passed} good runs stopped.
            </p>
            <fieldset>
              <legend>What was it allowed at sign-in?</legend>
              <div className="picks">
                <button type="button" aria-pressed={consent === null} onClick={() => change(policy, null)}>As recorded</button>
                {LEVELS.map((l) => <button key={l} type="button" aria-pressed={consent === l} onClick={() => change(policy, l)}>{MAY[l]}</button>)}
              </div>
              <p>An account can’t give more than it has itself.</p>
            </fieldset>
            <fieldset>
              <legend>Try it on one request</legend>
              <select aria-label="Request" value={run?.case ?? ""} onChange={(e) => swapRun(pick(run?.version ?? "sonnet-v1", e.target.value, run?.repeat ?? 1).id)}>
                <option value="" disabled>Pick one of the {site.cases.length}</option>
                {site.cases.map((c) => <option key={c.id} value={c.id}>{TALES[c.id].said}</option>)}
              </select>
              {run && (
                <>
                  <div className="picks" role="group" aria-label="Which AI">
                    {site.versions.map((v) => <button key={v.id} type="button" aria-pressed={run.version === v.id} onClick={() => swapRun(pick(v.id, run.case, run.repeat).id)}>{v.label.replace(", prompt v1", "").replace(", prompt v2", ", new instructions")}</button>)}
                  </div>
                  <div className="picks" role="group" aria-label="Which try">
                    {Array.from({ length: site.repeats }, (_, i) => <button key={i} type="button" aria-pressed={run.repeat === i + 1} onClick={() => swapRun(pick(run.version, run.case, i + 1).id)}>Try {i + 1}</button>)}
                  </div>
                  <p>
                    <button type="button" className="linkish" onClick={() => setSheet("steps")}>See every step of this one</button>
                    {example && <> <button type="button" className="linkish" onClick={() => { change({ ...policy, holdAfterInstruction: true }, consent); swapRun(example.id); }}>Show one the note rule would stop</button></>}
                  </p>
                </>
              )}
            </fieldset>
          </div>
        </Sheet>
      )}
    </div>
  );
}
