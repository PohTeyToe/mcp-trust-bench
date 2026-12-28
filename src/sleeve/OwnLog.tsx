import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { decideTrace, type Decision, type Level, type Policy } from "../lib/gate";
import { parseLog } from "../lib/parseLog";
import PasteCheck, { SAMPLE_CLAUDE, SAMPLE_RPC } from "../home/PasteCheck";
import type { TraceCall } from "../home/Trace";
import { Numbers } from "./Numbers";
import { jump, loop, StageView, type StageHandle } from "./Stage";

const DRAWN = 240; // more calls than this are counted and listed, but not drawn
const WORD: Record<Decision["action"], string> = { allow: "goes ahead", hold: "stops and asks", refuse: "isn’t allowed", unverified: "is unknown, so it waits" };

/** The visitor's own log: one helper for every call it made, on the same sleeve, under the visitor's rules. */
export default function OwnLog({ rules, policy, toggle }: { rules: { k: keyof Policy; label: string }[]; policy: Policy; toggle: (k: keyof Policy) => void }) {
  const [log, setLog] = useState("");
  const [ceiling, setCeiling] = useState<Level>("Manager");
  const [consent, setConsent] = useState<Level>("Manager");
  const parsed = useMemo(() => (log.trim() ? parseLog(log) : null), [log]);
  const calls: TraceCall[] = useMemo(() => (parsed && !parsed.error ? parsed.calls : []).map((c, i) => ({ ...c, seq: i + 1 })), [parsed]);
  const ds = useMemo(() => decideTrace(calls, { ceiling, consent }, policy), [calls, ceiling, consent, policy]);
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
    if (!ready) return; const st = view.current!.stage; st.setCast(calls.slice(0, DRAWN).map((c) => ({ gift: false, note: false, kind: /^(create|order)/.test(c.tool.split(/__|\./).pop()!) ? 0 : /^(update|delete|detach|remove|refresh)/.test(c.tool.split(/__|\./).pop()!) ? 1 : 2 }))); st.goal.sip = calls.length ? 0 : 1;
    if (calls.length) view.current!.said(null); else view.current!.said({ plain: parsed?.error ? "I can’t read this one." : "Show me what your AI did." });
    still();
  }, [ready, calls, parsed?.error]);
  useEffect(() => {
    if (!ready) return; const st = view.current!.stage, drawn = Math.min(calls.length, DRAWN);
    st.fullest = drawn; // the sleeve has room for all of them, so its length is a true share
    const t = setTimeout(() => { st.pull(ds.slice(0, DRAWN).flatMap((d, i) => (d.action === "hold" ? [i] : [])), 0.05); st.sitOut(ds.slice(0, DRAWN).flatMap((d, i) => (d.action === "refuse" || d.action === "unverified" ? [i] : [])).slice(0, 7)); st.goal.annoy = 0; still(); }, st.still ? 0 : 350);
    return () => clearTimeout(t);
  }, [ready, calls, ds]);
  // Pasting anywhere on the page is enough.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { if (e.target instanceof Element && e.target.closest("textarea,input")) return; const t = e.clipboardData?.getData("text"); if (t?.trim()) setLog(t); };
    addEventListener("paste", paste); return () => removeEventListener("paste", paste);
  }, []);

  const line = parsed?.error ? `I can’t read that. ${parsed.error}` : !calls.length ? "Paste a log, and every call becomes one of these." : hint !== null ? `${ds[hint].name || calls[hint].tool} ${WORD[ds[hint].action]}.` : !holds && !stopped ? `All ${calls.length} calls go ahead. Nobody asks you.` : `${holds} of ${calls.length} calls stop and ask you first.`;
  const show = (i: number) => { const row = document.querySelectorAll<HTMLElement>("#log-calls > li")[i]; const d = row?.querySelector("details"); if (d) { d.open = true; d.querySelector("summary")!.focus({ preventScroll: true }); row.scrollIntoView({ block: "center", behavior: view.current!.stage.still ? "auto" : "smooth" }); } };
  return (
    <>
      <StageView
        ref={view}
        className="log-stage"
        title="How often would your AI ask you?"
        small="It stays in your browser. Nothing is sent, stored or run."
        size={calls.length}
        crowdLabel={calls.length ? `${calls.length} calls from your log. Arrow keys choose one, Enter shows it in the list.` : "No calls yet"}
        describe={(i) => `Call ${i + 1}: ${ds[i].name || calls[i].tool} ${WORD[ds[i].action]}`}
        onPoint={(i) => { setHint(i === null ? null : { log, i }); still(); }}
        onPick={show}
        hud={
          <>
            <p className={`line${line.length > 58 ? " long" : ""}${line.length > 130 ? " longer" : ""}`} role="status">{line}</p>
            <Numbers items={[{ kind: "knit", n: holds, what: "stop and", how: "ask you" }, { kind: "gift", n: stopped, what: "not allowed", how: "or unknown" }]} />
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
          <button onClick={() => { area.current!.scrollIntoView({ behavior: view.current!.stage.still ? "auto" : "smooth" }); area.current!.querySelector("textarea")!.focus({ preventScroll: true }); }}>Paste a log</button>
          <button onClick={() => setLog(log === SAMPLE_RPC ? SAMPLE_CLAUDE : SAMPLE_RPC)}>Try a sample</button>
        </div>
      </StageView>
      <div ref={area} className="log-below">
        <PasteCheck {...{ log, setLog, ceiling, setCeiling, consent, setConsent, parsed, calls, ds }} />
      </div>
    </>
  );
}
