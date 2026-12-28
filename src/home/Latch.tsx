import { useLayoutEffect, useRef, type PointerEvent } from "react";

type Position = -1 | 0 | 1;
type Drag = { id: number; start: number; origin: number; travel: number };

// The two keys are independent tap targets. Only dragging the handle across
// a detent commits a decision, so a tap or a cancelled gesture can't approve.
export function Latch({
  recording,
  position,
  decide,
  disabled,
}: {
  recording: string;
  position: Position;
  decide: (direction: -1 | 1) => void;
  disabled: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);

  function cancel() {
    const element = rail.current;
    const active = drag.current;
    drag.current = null;
    if (!element || !active) return;
    element.removeAttribute("data-dragging");
    element.removeAttribute("data-choice");
    grip.current?.style.removeProperty("transform");
    if (element.hasPointerCapture(active.id)) element.releasePointerCapture(active.id);
  }

  useLayoutEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("resize", cancel);
      cancel();
    };
  }, [position, disabled, recording]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary || e.button !== 0 || drag.current) return;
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
    const choice =
      Math.abs(e.clientX - d.origin) < d.travel * 0.15 ? "" : value <= -0.68 ? "hold" : value >= 0.68 ? "approve" : "";
    if (choice !== e.currentTarget.dataset.choice) e.currentTarget.dataset.choice = choice;
  }

  return (
    <div
      className="latch"
      ref={rail}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={disabled ? "Locked latch" : "Slide left to hold or right to approve"}
      aria-disabled={disabled}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={position}
      aria-valuetext={disabled ? "No decision needed" : position < 0 ? "Held" : position > 0 ? "Approved" : "Waiting"}
      data-position={position}
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={(e) => {
        if (drag.current?.id === e.pointerId) cancel();
      }}
      onPointerCancel={(e) => {
        if (drag.current?.id === e.pointerId) cancel();
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        move(e);
        const choice = e.currentTarget.dataset.choice;
        cancel();
        if (e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight) return;
        if (choice) decide(choice === "hold" ? -1 : 1);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        const left = ["ArrowLeft", "Home"].includes(e.key);
        if (!left && !["ArrowRight", "End"].includes(e.key)) return;
        e.preventDefault();
        cancel();
        if (!e.repeat) decide(left ? -1 : 1);
      }}
    >
      <i className="guide" />
      <i className="grip" ref={grip}>
        {disabled && (
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <rect x="4" y="10" width="16" height="12" rx="2" fill="currentColor" />
          </svg>
        )}
      </i>
    </div>
  );
}
