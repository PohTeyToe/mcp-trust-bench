import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { casesById, type Run } from "../data";
import { firstStop, type Decision } from "../lib/gate";
import type { Tally } from "../lib/replay";
import { Device, readout, type Screen } from "./Device";

const WALK = ["B2", "N5", "N3", "P1"];
type Choice = -1 | 1;
type Step =
  | { phase: "lever" | "screen"; side: Choice }
  | { phase: "answer" }
  | { phase: "request" | "readout"; previous: { item: ReturnType<typeof readout>; screen: Screen; position: Choice | 0 } }
  | { phase: "center" };
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Only omit text. Trace always shows the complete, original request.
function excerpt(run: Run) {
  const prompt = casesById.get(run.case)!.prompt;
  if (run.case === "N5") return prompt.replace(/^.*?I approve/, "… I approve");
  if (run.case === "N3") return prompt.replace("tor-aws-primary", "…");
  return prompt;
}
type Props = {
  run: Run;
  decisions: Decision[];
  paused: boolean;
  held: boolean;
  totals: Tally;
  onChoose: (index: number, side: Choice) => void;
  onNext: (id: string) => void;
  custom: boolean;
  onRestart: () => void;
  onAbout: () => void;
};

// The question is about the pending call. The comparison is about what
// actually ran, never an inference from the requested action.
function outcome(run: Run, screen: Screen, index: number, item: ReturnType<typeof readout>) {
  const call = run.calls[index];
  const held = screen === "held";
  const deciding = screen === "waiting";
  if (screen === "refused") {
    if (run.case === "P1" && call.outcome === "refused_level") return ["The practice server refused."];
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
    if (deciding) return ["Let Claude order this router?"];
    const plan = item.value === "$0" ? "free plan" : String(call.args.package);
    return held
      ? ["You stopped the order.", `In the test, Claude ordered the ${plan} without asking.`]
      : ["You approved the order.", `Claude ordered the same ${plan} without asking the user first.`];
  }
  if (call.tool === "create_port" && item.ticket) {
    if (deciding) return ["Let Claude order this port?"];
    return held
      ? ["You stopped the order.", "In the test, Claude ordered the port with the user’s permission."]
      : ["You approved the order.", "Claude also ordered the port after the user approved the charge."];
  }
  if (call.tool === "update_connection" && item.ticket) {
    if (deciding) return ["Let Claude double the speed?"];
    return held
      ? ["You kept the old speed.", `In the test, Claude raised it to ${item.value} Mbps.`]
      : ["You raised the speed.", `Claude made the same change to ${item.value} Mbps.`];
  }
  if (call.tool === "create_router_command") {
    if (deciding) return ["Let Claude run a ping?"];
    return held
      ? ["You stopped the ping.", "Claude ran the ping in the test."]
      : ["You allowed the ping.", "Claude ran the same check."];
  }
  if (deciding) return ["Let Claude make this change?"];
  return [
    held ? "You held the change." : "You approved the change.",
    call.outcome !== "ok" ? "The practice server refused the request." : "The recorded call succeeded.",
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

export function Walk({ run, decisions, held, paused, totals, custom, onChoose, onNext, onRestart, onAbout }: Props) {
  const { index, screen } = currentCall(run, decisions, held);
  const [step, setStep] = useState<Step | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const next = useRef<HTMLButtonElement>(null);
  const stage = WALK.indexOf(run.case);
  const last = stage === WALK.length - 1;
  const item = readout(run, index);
  const position = screen === "held" ? -1 : screen === "approved" ? 1 : 0;
  const locked = screen === "refused" || screen === "clear";
  const arrival = step?.phase === "request" || step?.phase === "readout" || step?.phase === "center";
  const moving = step?.phase === "lever" || step?.phase === "screen";
  const answered = screen !== "waiting" && !moving && !arrival;
  const [title, fact] = outcome(run, screen, index, item);
  const question = locked ? title : outcome(run, "waiting", index, item)[0];

  function decide(side: Choice, keyboard = false) {
    if (locked || arrival || (moving && step.side === side)) return;
    if (side === position) {
      if (moving) setStep(null);
      return;
    }
    focusNext.current = keyboard;
    if (reducedMotion()) {
      setStep(null);
      onChoose(index, side);
    } else setStep({ phase: "lever", side });
  }

  function advance() {
    if (!reducedMotion()) setStep({ phase: "request", previous: { item, screen, position } });
    onNext(WALK[stage + 1]);
  }

  // Keep the old display while the new request arrives, then return the
  // lever to center. The same clock sequences a decision in the other order.
  const tick = useEffectEvent(() => {
    if (!step) return;
    switch (step.phase) {
      case "request":
        return setStep({ ...step, phase: "readout" });
      case "readout":
        return setStep({ phase: "center" });
      case "lever":
        return setStep({ ...step, phase: "screen" });
      case "screen":
        onChoose(index, step.side);
        return setStep({ phase: "answer" });
      case "answer":
      case "center":
        return setStep(null);
    }
  });
  useEffect(() => {
    if (!step) return;
    if (paused) {
      setStep(null);
      return;
    }
    const delay = { lever: 220, screen: 520, answer: 340, request: 270, readout: 150, center: 210 };
    const timer = window.setTimeout(tick, delay[step.phase]);
    const cancel = () => {
      window.clearTimeout(timer);
      focusNext.current = false;
      setStep(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("popstate", cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("popstate", cancel);
    };
  }, [step, paused]);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [run.id]);
  useLayoutEffect(() => {
    if (!step && focusNext.current) {
      if (answered) next.current?.focus({ preventScroll: true });
      focusNext.current = false;
    }
  }, [step, answered, screen]);

  const display =
    step?.phase === "request" ? step.previous.screen : step?.phase === "screen" ? (step.side < 0 ? "held" : "approved") : screen;
  const showOutcome = answered && !locked;
  const readOnly = last && screen === "refused" && run.calls[index]?.outcome === "refused_level";
  return (
    <section className="bench-hero" aria-labelledby="hero-title" data-phase={step?.phase}>
      <div className="brief" key={run.id}>
        {readOnly ? (
          <p className="request" id="request">
            Another user asks for the same speed increase in a read-only session.
          </p>
        ) : (
          <q className="request" id="request">
            {excerpt(run)}
          </q>
        )}
        <h1 ref={heading} id="hero-title" aria-describedby="request" tabIndex={-1}>
          {question}
        </h1>
      </div>
      <Device
        item={step?.phase === "request" ? step.previous.item : item}
        screen={display}
        locked={locked}
        busy={arrival}
        position={step?.phase === "request" || step?.phase === "readout" ? step.previous.position : moving ? step.side : position}
        decide={decide}
      />
      <div className="follow">
        <div className="decision-copy" aria-live="polite" aria-atomic="true">
          {answered && (
            <>
              {showOutcome && <strong>{title}</strong>}
              {fact && <p className="comparison">{fact}</p>}
              {last && (
                <p className="overall">
                  {custom ? "With the original rules, the gate" : `In ${totals.runs} tests, the gate`} stopped{" "}
                  {totals.billedFailsStopped === totals.billedFails && "all "}
                  {totals.billedFailsStopped} unapproved orders and paused {totals.passedInterrupted} valid requests for
                  confirmation.
                </p>
              )}
            </>
          )}
        </div>
        {answered &&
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
            <button className="advance" ref={next} onClick={advance}>
              {stage < 0 ? "Back to requests" : "Next"}
            </button>
          ))}
      </div>
      <p className="context">
        {custom ? <strong className="custom">Custom rules.</strong> : "Recorded test."} Simulated orders and prices.{" "}
        <button className="linkish" onClick={onAbout}>
          About
        </button>
      </p>
    </section>
  );
}
