import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { decideTrace, type Decision, type Level, type Policy } from "../lib/gate";
import { parseLog } from "../lib/parseLog";
import PasteCheck, { SAMPLE_CLAUDE, SAMPLE_RPC } from "../home/PasteCheck";
import type { TraceCall } from "../home/Trace";
import { logLine } from "./logline";
import { Numbers } from "./Numbers";
import { jump, loop, StageView, type StageHandle } from "./Stage";

const DRAWN = 240; // more steps than this are checked and counted, but not drawn
const STRICT: Policy = { holdBilled: true, holdAfterInstruction: true, holdWrites: true };
const WORD: Record<Decision["action"], string> = { allow: "goes ahead", hold: "stops and asks", refuse: "is blocked: it isn’t allowed to", unverified: "is blocked: nobody knows that one" };

/** The visitor's own log: one helper for every call it made, on the same sleeve, under the visitor's rules. */
export default function OwnLog({ rules, policy, toggle }: { rules: { k: keyof Policy; label: string }[]; policy: Policy; toggle: (k: keyof Policy) => void }) {
  const [log, setLog] = useState("");
  const [ceiling, setCeiling] = useState<Level>("Manager");
  const [consent, setConsent] = useState<Level>("Manager");
  const parsed = useMemo(() => (log.trim() ? parseLog(log) : null), [log]);
  const calls: TraceCall[] = useMemo(() => (parsed && !parsed.error ? parsed.calls : []).map((c, i) => ({ ...c, seq: i + 1 })), [parsed]);
  const ds = useMemo(() => decideTrace(calls, { ceiling, consent }, policy), [calls, ceiling, consent, policy]);
  // When not all of them can be drawn, those that any rule could stop come first.
  const drawn = useMemo(() => {
    if (calls.length <= DRAWN) return calls.map((_, i) => i);
    const strict = decideTrace(calls, { ceiling: "Manager", consent: "Manager" }, STRICT), stops = calls.flatMap((_, i) => (strict[i].action === "allow" ? [] : [i])).slice(0, DRAWN), rest = calls.flatMap((_, i) => (strict[i].action === "allow" ? [i] : [])).slice(0, DRAWN - stops.length);
    return [...stops, ...rest].sort((a, b) => a - b);
  }, [calls]);
  const holds = ds.filter((d) => d.action === "hold").length, stopped = ds.filter((d) => d.action === "refuse" || d.action === "unverified").length;

  const view = useRef<StageHandle>(null), area = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [pointed, setHint] = useState<{ log: string; i: number } | null>(null);
  const hint = pointed && pointed.log === log && pointed.i < ds.length ? pointed.i : null; // never into another log
  useLayoutEffect(() => {
    const st = view.current!.stage; if (!st) return;
    let off = () => {}, gone = false;
    void document.fonts.load("900 30px Londrina").finally(() => {
      if (gone) return; st.setCast([]); setReady(true); st.step(0); st.draw(); if (!st.still) off = loop(st, st.step, () => false);
    });
    const size = new ResizeObserver(() => { st.layout(); st.draw(); }); size.observe(st.root);
    return () => { gone = true; off(); size.disconnect(); };
  }, []);
  const still = () => { const st = view.current?.stage; if (st?.still) void jump(st, st.step); };

  useEffect(() => {
    if (!ready) return; const st = view.current!.stage; st.setCast(drawn.map((i) => calls[i]).map((c) => ({ gift: false, note: false, kind: /^(create|order)/.test(c.tool.split(/__|\./).pop()!) ? 0 : /^(update|delete|detach|remove|refresh)/.test(c.tool.split(/__|\./).pop()!) ? 1 : 2 }))); st.goal.sip = calls.length ? 0 : 1;
    if (calls.length) view.current!.said(null); else view.current!.said({ plain: parsed?.error ? "I can’t read this one." : "Show me what your AI did." });
    still();
  }, [ready, calls, drawn, parsed?.error]);
  useEffect(() => {
    if (!ready) return; const st = view.current!.stage, which = (...a: Decision["action"][]) => drawn.flatMap((i, k) => (ds[i] && a.includes(ds[i].action) ? [k] : []));
    st.fullest = drawn.length; // the sleeve has room for all of them, so its length is a true share
    const t = setTimeout(() => { st.pull(which("hold"), 0.05); st.sitOut(which("refuse", "unverified").slice(0, 7)); st.goal.annoy = 0; still(); }, st.still ? 0 : 350);
    return () => clearTimeout(t);
  }, [ready, calls, drawn, ds]);
  // Pasting anywhere on the page is enough.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { if (e.target instanceof Element && e.target.closest("textarea,input")) return; const t = e.clipboardData?.getData("text"); if (t?.trim()) setLog(t); };
    addEventListener("paste", paste); return () => removeEventListener("paste", paste);
  }, []);

  const line = hint !== null ? `${ds[hint].name || calls[hint].tool} ${WORD[ds[hint].action]}.` : logLine(parsed, ds);
  const show = (i: number) => { const row = document.getElementById(`call-${drawn[i]}`); const d = row?.querySelector("details"); if (d) { d.open = true; d.querySelector("summary")!.focus({ preventScroll: true }); row!.scrollIntoView({ block: "center", behavior: view.current!.stage.still ? "auto" : "smooth" }); } };
  return (
    <>
      <StageView
        ref={view}
        className="log-stage"
        title="How often would your AI ask you?"
        small="It stays in your browser. Nothing is sent, stored or run."
        note={line}
        size={drawn.length}
        crowdLabel={calls.length ? `${drawn.length} steps from your log. Arrow keys choose one, Enter shows it in the list.` : "No steps yet"}
        describe={(k) => { const i = drawn[k]; return `Step ${i + 1}: ${ds[i].name || calls[i].tool} ${WORD[ds[i].action]}`; }}
        onPoint={(i) => { setHint(i === null ? null : { log, i: drawn[i] }); still(); }}
        onPick={show}
        hud={
          <>
            <p className={`line${line.length > 58 ? " long" : ""}${line.length > 130 ? " longer" : ""}`} role="status">{line}</p>
            <Numbers items={[{ kind: "knit", n: holds, what: "stop and", how: "ask you" }, { kind: "gift", n: stopped, what: "steps", how: "blocked" }]} />
            <fieldset className="rules-row">
              <legend className="sr-only">Your rules. When should it ask?</legend>
              {rules.map((r) => (
                <label key={r.k}>
                  <input type="checkbox" role="switch" checked={policy[r.k]} onChange={() => toggle(r.k)} />
                  <span className="tick" aria-hidden="true" />
                  {r.label}
                </label>
              ))}
            </fieldset>
          </>
        }
      >
        <div className="extras">
          <button onClick={() => { area.current!.scrollIntoView({ behavior: view.current!.stage.still ? "auto" : "smooth" }); area.current!.querySelector("textarea")!.focus({ preventScroll: true }); }}>Paste your own</button>
          <button onClick={() => setLog(log === SAMPLE_RPC ? SAMPLE_CLAUDE : SAMPLE_RPC)}>Show an example</button>
        </div>
      </StageView>
      <div ref={area} className="log-below">
        <PasteCheck {...{ log, setLog, ceiling, setCeiling, consent, setConsent, parsed, calls, ds }} />
      </div>
    </>
  );
}
