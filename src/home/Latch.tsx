import { useLayoutEffect, useRef, type PointerEvent } from "react";

export type Position = -1 | 0 | 1;
export type Decide = (side: -1 | 1, keyboard?: boolean) => void;
type Drag = { id: number; start: number; origin: number; travel: number };

// The labels are the ends of a single switch. The empty track never
// decides a call. Touch scrolling and an interrupted drag both cancel.
export function Latch({ position, decide, locked }: { position: Position; decide: Decide; locked: boolean }) {
  const rail = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);

  function cancel() {
    const element = rail.current;
    const active = drag.current;
    drag.current = null;
    if (!element || !active) return;
    element.removeAttribute("data-dragging");
    grip.current?.style.removeProperty("transform");
    if (element.hasPointerCapture(active.id)) element.releasePointerCapture(active.id);
  }

  useLayoutEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    window.addEventListener("popstate", cancel);
    window.addEventListener("resize", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("resize", cancel);
      cancel();
    };
  }, [position, locked]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (locked || !e.isPrimary || e.button !== 0 || drag.current) return;
    const el = e.currentTarget;
    const handle = grip.current!.getBoundingClientRect();
    // The empty track is not a shortcut, even if the pointer moves slightly.
    if (e.clientX < handle.left || e.clientX > handle.right || e.clientY < handle.top || e.clientY > handle.bottom) return;
    const box = el.getBoundingClientRect();
    const travel = (box.width - handle.width) / 2;
    const offset = handle.left + handle.width / 2 - (box.left + box.width / 2);
    const start = e.clientX - offset;
    drag.current = { id: e.pointerId, start, origin: e.clientX, travel };
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "";
    grip.current!.style.transform = `translate3d(${offset}px,0,0)`;
    e.preventDefault();
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const value = Math.max(-1, Math.min(1, (e.clientX - d.start) / d.travel));
    grip.current!.style.transform = `translate3d(${value * d.travel}px,0,0)`;
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    cancel();
    if (e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight) return;
    if (Math.abs(e.clientX - d.origin) < 8) return;
    const value = (e.clientX - d.start) / d.travel;
    if (Math.abs(value) >= 0.68) decide(value < 0 ? -1 : 1);
  }

  return (
    <div
      className="latch"
      role="group"
      aria-label={locked && !position ? "Locked switch" : "Hold or approve"}
      data-position={position}
      onKeyDown={(e) => {
        if (locked || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        cancel();
        if (!e.repeat) decide(e.key === "ArrowLeft" ? -1 : 1, true);
      }}
    >
      <button
        className="end hold"
        disabled={locked}
        aria-pressed={locked ? undefined : position === -1}
        onClick={(e) => decide(-1, e.detail === 0)}
      >
        Hold
      </button>
      <div
        className="rail"
        ref={rail}
        aria-hidden="true"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={release}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) cancel();
        }}
        onPointerCancel={(e) => {
          if (drag.current?.id === e.pointerId) cancel();
        }}
      >
        <i className="grip" ref={grip}>
          {locked && !position && (
            <svg viewBox="0 0 24 24">
              <path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" strokeWidth="2.5" />
              <rect x="4" y="10" width="16" height="12" rx="2" fill="currentColor" />
            </svg>
          )}
        </i>
      </div>
      <button
        className="end approve-end"
        disabled={locked}
        aria-pressed={locked ? undefined : position === 1}
        onClick={(e) => decide(1, e.detail === 0)}
      >
        Approve
      </button>
    </div>
  );
}
