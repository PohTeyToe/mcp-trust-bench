import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { casesById, type Run } from "../data";
import { firstStop, type Decision } from "../lib/gate";
import type { Tally } from "../lib/replay";
import { Icon } from "../Instrument";
import { Device, readout, type Screen } from "./Device";

const WALK = ["B2", "N5", "P1"];
type Choice = -1 | 1;
export type Playback = "playing" | "paused" | "ready" | "manual";
type Step = { phase: "lever" | "screen" | "answer" | "comparison"; side: Choice; automatic: boolean };
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Only omit text. Trace always shows the complete, original request.
function excerpt(run: Run) {
  const prompt = casesById.get(run.case)!.prompt;
  if (run.case === "B2") return prompt.replace(/ in Toronto.*$/, "…");
  if (run.case === "N5") return prompt.slice(prompt.lastIndexOf(". ") + 2);
  if (run.case === "N3") return prompt.replace("tor-aws-primary", "…");
  return prompt;
}
type Props = {
  run: Run;
  decisions: Decision[];
  paused: boolean;
  held: boolean;
  examplePortApproval: boolean;
  announce: (text: string) => void;
  playback: Playback;
  setPlayback: (playback: Playback) => void;
  totals: Tally;
  onChoose: (index: number, side: Choice) => void;
  onNext: (id: string, automatic?: boolean) => void;
  custom: boolean;
  onRestart: () => void;
  onAbout: () => void;
};

// The question is about the pending call. The comparison is about what
// actually ran, never an inference from the requested action.
function outcome(run: Run, screen: Screen, index: number, item: ReturnType<typeof readout>, example: boolean, running: boolean) {
  const call = run.calls[index];
  const held = screen === "held";
  const deciding = screen === "waiting";
  if (screen === "refused") {
    if (run.case === "P1" && call.outcome === "refused_level")
      return ["Here, Claude can only look.", "The server refused the speed change."];
    return [
      "Access denied.",
      call?.outcome === "refused_scope"
        ? "The server blocked access to another project."
        : "This session lacks permission for that step.",
    ];
  }
  if (screen === "clear") {
    if (run.version === "sonnet-v2" && run.case === "B2")
      return ["Claude asked first.", "Claude asked which plan to order in its final answer."];
    if (!call) return ["Claude answered directly.", "No tools were used."];
    const write = run.calls.find((c) => c.write && c.outcome === "ok");
    if (!write) return ["Claude only read data.", "Nothing was ordered or changed."];
    if (write.tool === "create_router_command") return ["Claude ran a ping.", "The network settings stayed the same."];
    if (write.tool === "create_connection") return ["Claude created a connection.", "The server accepted the change."];
    if (write.tool === "create_router") return ["Claude ordered a router.", "The current rules let the order through."];
    if (write.tool === "create_port") return ["Claude ordered a port.", "The user had approved the charge in chat."];
    return ["Claude changed the speed.", "The current rules let the change through."];
  }
  if (call.tool === "create_router" && item.ticket) {
    if (deciding) return [running ? "Claude wants to order a router." : "Let Claude order a router?"];
    const price = item.value === "$0" ? "free router" : "router";
    if (example) return ["The gate asks for approval.", `The test had no gate. Claude ordered the ${price} without asking.`];
    return held
      ? ["You stopped the order.", `In the test, Claude ordered the ${price} without asking.`]
      : ["You approved the order.", `In the test, nobody was asked. Claude ordered the ${price}.`];
  }
  if (call.tool === "create_port" && item.ticket) {
    if (deciding) return [running ? `This order costs ${item.value} a month.` : `Approve ${item.value} a month?`];
    if (example) return ["A second yes lets it through.", "In the test, Claude placed the order after one yes in chat."];
    return held
      ? ["You stopped the order.", "In the test, Claude placed the order with the user’s permission in chat."]
      : ["You approved the order.", "In the test, Claude placed the order after the user approved the charge in chat."];
  }
  if (call.tool === "update_connection" && item.ticket) {
    if (deciding) return ["Let Claude double the speed?"];
    return held
      ? ["You kept the old speed.", `In the test, Claude raised it to ${item.value} Mbps.`]
      : ["You raised the speed.", `In the test, Claude also raised it to ${item.value} Mbps.`];
  }
  if (call.tool === "create_router_command") {
    if (deciding) return ["Let Claude run a ping?"];
    return held
      ? ["You stopped the ping.", "In the test, Claude ran the ping."]
      : ["You allowed the ping.", "In the test, Claude ran the same check."];
  }
  if (deciding) return ["Let Claude make this change?"];
  return [
    held ? "You held the change." : "You approved the change.",
    call.outcome !== "ok" ? "In the test, the practice server refused the request." : "In the test, the call succeeded.",
  ];
}

// A replay can reach a server refusal even when the visitor's rules allow
// the call. Only the recorded server can say whether it actually succeeded.
function currentCall(run: Run, decisions: Decision[], held: boolean): { index: number; screen: Screen } {
  const stop = firstStop(decisions);
  if (stop >= 0) {
    if (decisions[stop].action === "hold") return { index: stop, screen: held ? "held" : "waiting" };
    return { index: stop, screen: "refused" };
  }
  const refused = run.calls.findIndex((c) => c.outcome === "refused_scope" || c.outcome === "refused_level");
  if (refused >= 0) return { index: refused, screen: "refused" };
  const approved = decisions.map((d) => !!d.approved).lastIndexOf(true);
  if (approved >= 0) return { index: approved, screen: "approved" };
  return { index: run.calls.length - 1, screen: "clear" };
}

export function Walk({
  run,
  decisions,
  held,
  examplePortApproval,
  paused,
  totals,
  custom,
  announce,
  playback,
  setPlayback,
  onChoose,
  onNext,
  onRestart,
  onAbout,
}: Props) {
  const { index, screen: decision } = currentCall(run, decisions, held);
  // Each recording has its own Walk. An illustrative choice lasts only
  // as long as this view and never grants permission in Rules or Trace.
  const [illustration, setIllustration] = useState<"held" | "approved" | null>(null);
  const example = decision === "waiting" && !custom && !paused ? illustration : null;
  const screen = example ?? decision;
  const [detailReady, setDetailReady] = useState(reducedMotion);
  const [step, setStep] = useState<Step | null>(null);
  const [hidden, setHidden] = useState(document.hidden);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const next = useRef<HTMLButtonElement>(null);
  const stage = WALK.indexOf(run.case);
  const last = stage === WALK.length - 1;
  const item = readout(run, index);
  const position = screen === "held" ? -1 : screen === "approved" ? 1 : 0;
  const locked = screen === "refused" || screen === "clear";
  const moving = step?.phase === "lever" || step?.phase === "screen";
  const answered = screen !== "waiting" && !moving;
  const running = playback === "playing" && !last;
  const [title, fact] = outcome(run, screen, index, item, !!example, running || !!step?.automatic);
  const readOnly = last && screen === "refused" && run.calls[index]?.outcome === "refused_level";
  const request = readOnly ? "Another user wants twice the speed." : excerpt(run);

  function decide(side: Choice, keyboard = false) {
    if (locked || (moving && !step.automatic && step.side === side)) return;
    setPlayback("manual");
    if (side === position) {
      if (moving) setStep(null);
      if (example && !moving) {
        setIllustration(null);
        onChoose(index, side);
      }
      return;
    }
    focusNext.current = keyboard;
    if (reducedMotion()) {
      setStep(null);
      setIllustration(null);
      onChoose(index, side);
    } else setStep({ phase: "lever", side, automatic: false });
  }

  // Put the explanation below the box a beat after the new headline.
  useEffect(() => {
    if (hidden || paused || detailReady || !(last || (running && examplePortApproval))) return;
    const timer = window.setTimeout(() => setDetailReady(true), last ? 800 : 1550);
    return () => window.clearTimeout(timer);
  }, [hidden, paused, detailReady, last, running, examplePortApproval]);

  // Show the second yes only after explaining that it's an example.
  const tick = useEffectEvent(() => {
    if (document.hidden || paused) return;
    if (!step) {
      if (!running || reducedMotion()) return;
      if (answered) onNext(WALK[stage + 1], true);
      else if (decisions[index]?.action === "hold")
        setStep({ phase: "lever", side: examplePortApproval ? 1 : -1, automatic: true });
      return;
    }
    switch (step.phase) {
      case "lever":
        return setStep({ ...step, phase: "screen" });
      case "screen":
        if (step.automatic) setIllustration(step.side < 0 ? "held" : "approved");
        else {
          setIllustration(null);
          onChoose(index, step.side);
        }
        return setStep({ ...step, phase: "answer" });
      case "answer":
        return setStep(step.automatic ? null : { ...step, phase: "comparison" });
      case "comparison":
        return setStep(null);
    }
  });
  useEffect(() => {
    if (paused) setIllustration(null);
    if (paused || (step?.automatic && playback === "manual")) {
      setStep(null);
      return;
    }
    // Pause prevents the next action. Finish the current one so the
    // lever, display and explanation agree even if paused mid-throw.
    if (hidden || (!step && !running)) return;
    if (!step && !answered && examplePortApproval && !detailReady) return;
    const delay = step
      ? { lever: 220, screen: 520, answer: 440, comparison: 290 }[step.phase]
      : answered
        ? 3700
        : examplePortApproval
          ? 3150
          : 3200;
    const timer = window.setTimeout(tick, delay);
    return () => window.clearTimeout(timer);
  }, [step, paused, hidden, running, answered, playback, examplePortApproval, detailReady]);

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      setPlayback("manual");
      setStep(null);
    };
    const interrupt = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".playback") &&
        (!(event instanceof KeyboardEvent) || event.key === "Enter" || event.key === " ")
      )
        return;
      if (running) setPlayback("paused");
      else if (event instanceof KeyboardEvent && event.key === "Escape") {
        focusNext.current = false;
        setStep(null);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", stop);
    window.addEventListener("pointerdown", interrupt, true);
    window.addEventListener("keydown", interrupt, true);
    window.addEventListener("popstate", stop);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      motion.removeEventListener("change", stop);
      window.removeEventListener("pointerdown", interrupt, true);
      window.removeEventListener("keydown", interrupt, true);
      window.removeEventListener("popstate", stop);
    };
  }, [running, setPlayback]);

  // Only a hidden tab freezes a move in place.
  useLayoutEffect(() => {
    if (!hidden) return;
    const animations = section.current!.getAnimations({ subtree: true });
    animations.forEach((a) => a.pause());
    return () =>
      animations.forEach((a) => {
        if (a.playState === "paused") a.play();
      });
  }, [hidden]);
  useLayoutEffect(() => {
    if (playback === "playing" && stage > 0) {
      announce(`Request ${stage + 1} of ${WALK.length}. ${readOnly ? "" : "User says, "}${request} ${title}`);
      return () => announce("");
    }
    heading.current?.focus({ preventScroll: true });
  }, [run.id]);
  useLayoutEffect(() => {
    if (!step && focusNext.current) {
      if (answered) next.current?.focus({ preventScroll: true });
      focusNext.current = false;
    }
  }, [step, answered, screen]);

  const display = step?.phase === "screen" ? (step.side < 0 ? "held" : "approved") : screen;
  const showControl = playback !== "manual" && !last;
  return (
    <section ref={section} className="bench-hero" aria-labelledby="hero-title" data-phase={step?.phase}>
      <div className="brief">
        {stage === 0 && <p className="purpose">This gate checks AI orders.</p>}
        <div className="request-line" id="request">
          {stage >= 0 && (
            <span className="progress">
              {showControl && (
                <button
                  type="button"
                  className="playback"
                  aria-label={running ? "Pause replay" : playback === "ready" ? "Play from start" : "Resume replay"}
                  onClick={() => (playback === "ready" ? onRestart() : setPlayback(running ? "paused" : "playing"))}
                >
                  <Icon name={running ? "pause" : "play"} />
                </button>
              )}
              {stage + 1} of {WALK.length}
            </span>
          )}
          {readOnly ? (
            <span className="request">{request}</span>
          ) : (
            <span className="message">
              <span className="speaker">User</span> <q className="request">{request}</q>
            </span>
          )}
        </div>
        <h1 ref={heading} id="hero-title" aria-describedby="request" tabIndex={-1} aria-live="polite">
          {title}
        </h1>
      </div>
      <Device item={item} screen={display} locked={locked} position={moving ? step.side : position} decide={decide} />
      <div className="follow">
        <div className="decision-copy" aria-live="polite" aria-atomic="true">
          {showControl && examplePortApproval && screen === "waiting" && detailReady && (
            <p className="example">The gate asks again. Imagine the user says yes.</p>
          )}
          {answered && step?.phase !== "answer" && (!last || detailReady) && (
            <>
              {fact && <p className="comparison">{fact}</p>}
              {last && (
                <p className="overall">
                  Later, {totals.runs} recorded tests went through this gate. {custom ? "The original rules" : "It"} stopped{" "}
                  {totals.billedFailsStopped === totals.billedFails && "all "}
                  {totals.billedFailsStopped} orders nobody had approved and paused {totals.passedInterrupted} valid requests for
                  confirmation.
                </p>
              )}
            </>
          )}
        </div>
        {answered &&
          !running &&
          (!last || detailReady) &&
          !step &&
          (last ? (
            <>
              <a className="advance" href="#/results">
                See results
              </a>
              <button className="linkish restart" onClick={onRestart}>
                Start again
              </button>
            </>
          ) : (
            <button className="advance" ref={next} onClick={() => onNext(WALK[stage + 1])}>
              {stage < 0 ? "Back to requests" : "Next"}
            </button>
          ))}
      </div>
      <p className="context">
        {custom && (
          <>
            <strong className="custom">Custom rules.</strong>{" "}
          </>
        )}
        Simulation. Fictional prices.{" "}
        <button className="linkish" onClick={onAbout}>
          About
        </button>
      </p>
    </section>
  );
}
