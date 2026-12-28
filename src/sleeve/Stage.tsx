import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createStage, type Stage } from "./stage";
import type { Reply, Words } from "./play";

export interface StageHandle {
  stage: Stage;
  said(w: Words | null): void;
  says(w: Reply | null): void;
}
export const stillMedia = () => matchMedia("(prefers-reduced-motion: reduce)");

/** The drawing, the two bubbles and the crowd you can touch. What happens in it is up to the page. */
export const StageView = forwardRef<
  StageHandle,
  {
    title: string;
    small: string;
    hud: ReactNode;
    children?: ReactNode;
    crowdLabel: string;
    size: number;
    className?: string;
    onYes?: () => void;
    onNo?: () => void;
    onTrace?: () => void;
    onClose?: () => void;
    onWords?: () => void;
    onReach?: () => void;
    note?: string; // what the lever would do to the open run
    onPoint: (i: number | null, touch?: boolean) => void;
    onPick: (i: number) => void;
    describe: (i: number) => string;
    press?: boolean;
  }
>(function StageView(p, ref) {
  const root = useRef<HTMLDivElement>(null), crowd = useRef<HTMLCanvasElement>(null), sky = useRef<HTMLCanvasElement>(null), seat = useRef<HTMLCanvasElement>(null), her = useRef<HTMLCanvasElement>(null), hero = useRef<HTMLCanvasElement>(null), band = useRef<HTMLCanvasElement>(null);
  const said = useRef<HTMLDivElement>(null), says = useRef<HTMLDivElement>(null), field = useRef<HTMLDivElement>(null), hud = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [request, setSaid] = useState<Words | null>(null);
  const [reply, setSays] = useState<Reply | null>(null);
  const [exact, setExact] = useState({ said: false, says: false });
  const drag = useRef(false);
  const cursor = useRef(-1);
  useEffect(() => { cursor.current = -1; setLabel(""); }, [p.size]);
  const [label, setLabel] = useState("");

  useLayoutEffect(() => {
    stage.current = createStage({ root: root.current!, crowd: crowd.current!, sky: sky.current!, seat: seat.current!, her: her.current!, hero: hero.current!, band: band.current!, said: said.current!, says: says.current!, field: field.current!, hud: hud.current! }, stillMedia().matches);
  }, []);
  useImperativeHandle(ref, () => ({
    get stage() { return stage.current!; },
    said: (w) => { setExact((e) => (e.said ? { ...e, said: false } : e)); setSaid(w); },
    says: (w) => { setExact((e) => (e.says ? { ...e, says: false } : e)); setSays(w); },
  }), []);
  useLayoutEffect(() => { if (request) stage.current?.pop("said", request.calm); }, [request]);
  useLayoutEffect(() => { if (reply) stage.current?.pop("says"); }, [reply]);
  useLayoutEffect(() => { stage.current?.place(); }, [exact, p.note]);

  const local = (e: React.PointerEvent) => { const b = root.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const move = (e: React.PointerEvent) => { const before = stage.current!.hover, i = stage.current!.point(local(e), drag.current && e.pointerType !== "mouse"); if (i !== before) p.onPoint(i, e.pointerType !== "mouse"); };
  const leave = () => { if (!drag.current) { stage.current!.point(null); p.onPoint(null); } };
  const words = (k: "said" | "says") => { setExact((e) => ({ ...e, [k]: !e[k] })); p.onWords?.(); };
  const wordsButton = (k: "said" | "says") => (
    <button className="words" onClick={() => words(k)} aria-pressed={exact[k]}>
      {exact[k] ? "plain words" : "original words"}
    </button>
  );
  return (
    <div ref={root} className={`stage ${p.className ?? ""}`}>
      <h1 tabIndex={-1}>{p.title}</h1>
      <canvas ref={crowd} aria-hidden="true" />
      <canvas ref={seat} aria-hidden="true" />
      <canvas ref={her} aria-hidden="true" />
      <canvas ref={band} aria-hidden="true" />
      <canvas ref={sky} aria-hidden="true" />
      <canvas ref={hero} aria-hidden="true" className="hero-canvas" />
      <div
        ref={field}
        className="crowd-field"
        tabIndex={0}
        role="application"
        aria-label={label || p.crowdLabel}
        aria-roledescription="crowd"
        onPointerMove={move}
        onPointerLeave={leave}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerUp={(e) => { drag.current = false; const i = stage.current!.hover; if (e.pointerType !== "mouse") stage.current!.point(null); if (i !== null) p.onPick(i); else if (e.pointerType !== "mouse") p.onPoint(null); }}
        onPointerCancel={() => { drag.current = false; leave(); }}
        // The card can come up right under the finger. Without this, the click that ends the same touch would press a button on it.
        onTouchEnd={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (cursor.current >= 0) p.onPick(cursor.current); return; }
          if (!d || !stage.current!.size) return;
          e.preventDefault();
          cursor.current = cursor.current < 0 ? stage.current!.neighbour(Math.floor(stage.current!.size / 2), 0, 1) : stage.current!.neighbour(cursor.current, d[0], d[1]);
          stage.current!.hoverOn(cursor.current); setLabel(p.describe(cursor.current)); p.onPoint(cursor.current);
        }}
        onBlur={() => { stage.current!.hoverOn(null); p.onPoint(null); }}
      />
      <div ref={said} className="bubble said" hidden={!request}>
        {request && <Speech text={exact.said ? `“${request.exact}”` : request.plain} button={request.exact ? wordsButton("said") : null} />}
      </div>
      <div ref={says} className={`bubble says ${reply?.kind ?? ""}`} hidden={!reply} onPointerEnter={(e) => e.pointerType === "mouse" && reply?.kind === "ask" && p.onReach?.()}>
        {reply && (
          <>
            <Speech text={exact.says ? `“${reply.exact}”` : reply.plain} button={reply.exact ? wordsButton("says") : null} />
            {reply.more && <p className="more">{reply.more}</p>}
            {reply.kind === "case" && p.note && <p className="more rule" aria-hidden="true">{p.note}</p>}
            {reply.kind === "ask" && (
              <div className="keys">
                <button className={p.press ? "pressed" : ""} onClick={p.onYes}>Yes</button>
                <button onClick={p.onNo}>No</button>
              </div>
            )}
            {reply.kind === "case" && (
              <div className="keys">
                <button onClick={p.onTrace}>See every step</button>
                <button className="quiet" onClick={p.onClose}>Close</button>
              </div>
            )}
          </>
        )}
      </div>
      <div ref={hud} className="hud">{p.hud}</div>
      <p className="small-line">{p.small}</p>
      {p.children}
    </div>
  );
});

/** The button stays with the last word instead of dropping to a line of its own. */
function Speech({ text, button }: { text: string; button: ReactNode }) {
  const at = text.lastIndexOf(" ") + 1;
  return <p>{button ? <><span>{text.slice(0, at)}</span><span className="last"><span>{text.slice(at)}</span> {button}</span></> : text}</p>;
}

/** Runs a step function every frame, and nothing at all in a hidden tab. */
export function loop(stage: Stage, step: (dt: number) => void, frozen: () => boolean): () => void {
  let raf = 0, last = 0, rested = false;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const gap = last ? t - last : 0; last = t; if (gap < 0) return;
    stage.late(gap);
    if (frozen()) return;
    step(Math.min(0.05, gap / 1000));
    // After a late frame, leave out one painting. That lets a slow machine catch up instead of falling further behind.
    if (gap > 25 && !rested) rested = true;
    else { rested = false; stage.draw(); }
  };
  const go = () => { cancelAnimationFrame(raf); last = 0; if (!document.hidden) raf = requestAnimationFrame(frame); };
  go(); document.addEventListener("visibilitychange", go);
  return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", go); };
}
/** Less motion: go straight to the outcome and draw once. */
export async function jump(stage: Stage, step: (dt: number) => void) { for (let i = 0; i < 16; i++) { step(0.2); await null; await null; await null; } stage.draw(); }
