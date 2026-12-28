import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { casesById, runsById, site } from "../data";
import type { Level, Policy } from "../lib/gate";
import type { RecordedRun } from "../lib/replay";
import { count, firstWords, LEVER, leverLine, STOPS, stopOf, TALES, underRule, verdict, type SleeveRun } from "./facts";
import { createPlay, type Play } from "./play";
import { jump, loop, StageView, stillMedia, type StageHandle } from "./Stage";
import { Numbers } from "./Numbers";
import { Icon } from "../Instrument";

const runs = site.runs as unknown as SleeveRun[];
export const sessionOf = (r: { case: string }) => site.sessions[casesById.get(r.case)!.session];
const tallies = LEVER.map((p) => count(runs as RecordedRun[], sessionOf, p));

export default function Sleeve({ caseId, policy, consent, setPolicy, resetRules, revision, busy, onOpen, onTrace, onFind }: {
  caseId: string | null;
  policy: Policy;
  consent: Level | null;
  setPolicy: (p: Policy) => void;
  resetRules: () => void;
  revision: number; // goes up when the rules were changed by hand, not by the lever
  busy: boolean; // a sheet is open on top
  onOpen: (id: string | null) => void;
  onTrace: () => void;
  onFind: () => void;
}) {
  const view = useRef<StageHandle>(null), knob = useRef<HTMLDivElement>(null), cloth = useRef<HTMLDivElement>(null), range = useRef<HTMLInputElement>(null);
  const [play, setPlay] = useState<Play | null>(null);
  const [text, setText] = useState({ line: "", aloud: "" });
  const [press, setPress] = useState(false);
  const [done, setDone] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const stop = stopOf(policy, consent), own = stop < 0;
  const now = useMemo(() => (own ? count(runs as RecordedRun[], sessionOf, policy, consent) : tallies[stop]), [own, stop, policy, consent]);
  const shown = useRef<string | null>(caseId);
  const latest = useRef({ caseId, onOpen, setPolicy, resetRules });
  latest.current = { caseId, onOpen, setPolicy, resetRules };

  useLayoutEffect(() => {
    const v = view.current!, stage = v.stage;
    if (!stage) return;
    const pl = createPlay(stage, {
      said: (w) => v.said(w), says: (w) => v.says(w),
      line: (line, aloud) => setText((t) => ({ line, aloud: aloud ? line : t.aloud })),
      stop: (l) => { latest.current.resetRules(); latest.current.setPolicy(LEVER[l]); },
      knob: (x) => { knob.current!.style.transform = `translateX(${(x / 2) * (range.current!.clientWidth - 54)}px)`; cloth.current!.style.transform = `scaleX(${0.03 + (x / 2) * 0.97})`; range.current!.value = String(x); },
      press: setPress,
      answered: setDone,
      closed: () => { shown.current = null; if (latest.current.caseId) latest.current.onOpen(null); },
    }, runs, site.cases, sessionOf, site.injections[0].text);
    setPlay(pl);
    let off = () => {}, gone = false;
    const settle = () => { if (!gone && stage.still) void jump(stage, pl.step); };
    // Everything heavy happens before the first frame, so the film doesn't stumble as it opens.
    void Promise.all([document.fonts.load("900 30px Londrina"), document.fonts.load("400 30px Londrina")]).finally(() => {
      if (gone) return;
      const start = latest.current.caseId ? pl.index(latest.current.caseId) : null;
      pl.begin(start); setReady(true); stage.step(0); stage.draw();
      if (stage.still) settle(); else { const t = window.setTimeout(() => { off = loop(stage, pl.step, () => pl.frozen); }, 60); off = () => clearTimeout(t); }
    });
    const size = new ResizeObserver(() => { stage.layout(); pl.knobAgain(); stage.draw(); });
    size.observe(stage.root);
    return () => { gone = true; off(); size.disconnect(); };
  }, []);
  // With less motion nothing runs between touches: every change is drawn once.
  const after = () => { if (view.current?.stage.still && play) void jump(view.current.stage, play.step); };

  useEffect(() => {
    if (!play || !ready || shown.current === caseId) return;
    shown.current = caseId; const i = caseId ? play.index(caseId) : null;
    if (i !== null) play.open(i); else play.close(); after();
  }, [play, ready, caseId]);
  const seen = useRef(revision);
  useEffect(() => { if (!play || !ready || seen.current === revision) return; seen.current = revision; play.rules(now, stop); after(); }, [play, ready, revision, now, stop]);
  useEffect(() => { if (play) play.elsewhere = busy; }, [play, busy]);
  useEffect(() => {
    const up = () => { if (!play || !dragging.current) return; dragging.current = false; play.down = false; play.drop(play.level); after(); };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    return () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
  }, [play]);
  const dragging = useRef(false);
  const drop = (l: number) => { play!.drop(Math.max(0, Math.min(2, l))); after(); };
  const open = (i: number) => { shown.current = runs[i].id; play!.open(i); onOpen(runs[i].id); after(); };

  const numbers = [
    { kind: "gift" as const, n: now.caught ? now.caught : now.unapproved, what: now.caught ? "unapproved orders" : "unapproved orders", how: now.caught ? "caught" : "went out" },
    { kind: "knit" as const, n: now.needless - done, what: "good requests", how: done ? "still waiting" : "kept waiting" },
  ];
  return (
    <StageView
      ref={view}
      title="How often should an AI have to ask you?"
      small={`Each of these ${runs.length} is one recorded request to an AI, in a made-up company with made-up prices.`}
      size={runs.length}
      crowdLabel={`${runs.length} recorded runs. Arrow keys choose one, Enter opens it.`}
      describe={(i) => `Run ${i + 1} of ${runs.length}. ${TALES[runs[i].case].said}`}
      press={press}
      onYes={() => { play!.answer(true); after(); }}
      onNo={() => { play!.answer(false); after(); }}
      onTrace={onTrace}
      onClose={() => { shown.current = null; play!.close(); onOpen(null); after(); }}
      onWords={() => play!.hold()}
      onReach={() => play?.reach()}
      note={text.line}
      onPoint={(i, touch) => { play?.look(i, touch); after(); }}
      onPick={open}
      hud={
        <>
          <p className={`line${text.line.length > 58 ? " long" : ""}`} aria-hidden="true">{text.line}</p>
          <p className="sr-only" role="status">{text.aloud}</p>
          <Numbers items={numbers} />
          <div className={`lever${own ? " own" : ""}`}>
            <div className="track"><i /><i /><i /><div className="cloth" ref={cloth} /></div>
            <div className="knob" ref={knob} />
            <input
              ref={range} type="range" min="0" max="2" step="0.01" defaultValue="0" aria-label="How often it has to ask" aria-valuetext={own ? "Your own rules" : `${STOPS[stop]}. ${leverLine(stop, tallies)}`}
              onPointerDown={() => { dragging.current = true; if (play) play.down = true; }}
              onInput={(e) => { play!.lever(+e.currentTarget.value); after(); }}
              onKeyDown={(e) => {
                const at = own ? play!.level : stop, d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 1, PageDown: -1 }[e.key], to = e.key === "Home" ? 0 : e.key === "End" ? 2 : d ? at + d : null;
                if (to !== null) { e.preventDefault(); drop(to); }
              }}
            />
            {own && <button className="back" onClick={() => drop(play!.level)}>Your own rules. Back to the lever</button>}
            <div className="stops">{STOPS.map((s, l) => <button key={s} className={l === stop ? "on" : ""} aria-pressed={l === stop} onClick={() => drop(l)}>{s}</button>)}</div>
          </div>
        </>
      }
    >
      <div className="extras">
        <button onClick={onFind}>Find a request</button>
      </div>
      {!stillMedia().matches && <button className="pause" aria-label={paused ? "Play the film" : "Pause the film"} aria-pressed={paused} onClick={() => { setPaused(!paused); play!.pause(!paused); }}><Icon name={paused ? "play" : "pause"} /></button>}
      <ul className="sr-only" aria-label="What the lever does">
        {tallies.map((_, l) => <li key={l}>{STOPS[l]}: {leverLine(l, tallies)}</li>)}
      </ul>
      {caseId && runsById.has(caseId) && (
        <div className="sr-only" role="region" aria-label="The open run">
          {(() => { const r = runsById.get(caseId)! as unknown as SleeveRun, i = runs.indexOf(r); return <p>Asked: {casesById.get(r.case)!.prompt} It did: {TALES[r.case].did(r)} It answered: {firstWords(r.answer)} {verdict(r)} {underRule(r, now.asks[i], now.fates[i])}</p>; })()}
        </div>
      )}
    </StageView>
  );
}
