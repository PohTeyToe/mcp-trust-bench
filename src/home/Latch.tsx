import { useLayoutEffect, useRef, type PointerEvent } from "react";

type Position = -1 | 0 | 1;
type Drag = { id: number; start: number; origin: number; travel: number };

// The two keys are independent tap targets. Only dragging the handle across
// a detent commits a decision, so a tap or a cancelled gesture can't approve.
export function Latch({
  position,
  decide,
  disabled,
}: {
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
  }, [position, disabled]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary || e.button !== 0 || drag.current) return;
    const el = e.currentTarget;
    const handle = grip.current!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const travel = (box.width - handle.width) / 2;
    // Catch a moving handle where it is, including during spring return.
    const onGrip = e.clientX >= handle.left && e.clientX <= handle.right;
    const center = onGrip ? handle.x + handle.width / 2 : e.clientX;
    const value = Math.max(-1, Math.min(1, (center - box.x - box.width / 2) / travel));
    const start = e.clientX - value * travel;
    drag.current = { id: e.pointerId, start, origin: e.clientX, travel };
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "";
    grip.current!.style.transform = `translate3d(${value * travel}px,0,0)`;
    e.preventDefault();
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const value = Math.max(-1, Math.min(1, (e.clientX - d.start) / d.travel));
    grip.current!.style.transform = `translate3d(${value * d.travel}px,0,0)`;
    const choice = Math.abs(e.clientX - d.origin) < 5 ? "" : value <= -0.68 ? "hold" : value >= 0.68 ? "approve" : "";
    if (choice !== e.currentTarget.dataset.choice) e.currentTarget.dataset.choice = choice;
  }

  return (
    <div
      className="latch"
      ref={rail}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Slide left to hold or right to approve"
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
        const left = ["ArrowLeft", "ArrowDown", "Home"].includes(e.key);
        if (!left && !["ArrowRight", "ArrowUp", "End"].includes(e.key)) return;
        e.preventDefault();
        cancel();
        if (!e.repeat) decide(left ? -1 : 1);
      }}
    >
      <i className="guide" />
      <i className="grip" ref={grip} />
    </div>
  );
}
