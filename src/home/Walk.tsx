import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { casesById, type Run } from "../data";
import { firstStop, type Decision } from "../lib/gate";
import type { Tally } from "../lib/replay";
import { Device, readout, type Screen } from "./Device";

const WALK = ["B2", "N5", "N3", "P1"];
type Choice = -1 | 1;
type Step = { side: Choice; phase: "lever" | "screen" };
type Props = {
  run: Run;
  decisions: Decision[];
  paused: boolean;
  held: boolean;
  totals: Tally;
  onChoose: (index: number, side: Choice) => void;
  onChange: () => void;
  onNext: (id: string) => void;
  onAbout: () => void;
};

// The question is about the pending call. The comparison is about what
// actually ran, never an inference from the requested action.
function outcome(run: Run, screen: Screen, index: number, item: ReturnType<typeof readout>, gateRefused: boolean) {
  const call = run.calls[index];
  const held = screen === "held";
  const deciding = screen === "waiting";
  if (screen === "refused") {
    if (run.case === "P1" && call.outcome === "refused_level")
      return [
        gateRefused ? "The gate blocked it." : "The server blocked it.",
        "This user had read-only access, so Claude couldn’t raise the speed.",
      ];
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
    if (deciding) return ["Let Claude raise the speed?"];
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
function currentCall(run: Run, decisions: Decision[], held: boolean): { index: number; screen: Screen; gateRefused?: boolean } {
  const stop = firstStop(decisions);
  if (stop >= 0) {
    if (decisions[stop].action === "hold") return { index: stop, screen: held ? "held" : "waiting" };
    return { index: stop, screen: "refused", gateRefused: true };
  }
  const refused = run.calls.findIndex((c) => c.outcome === "refused_scope" || c.outcome === "refused_level");
  if (refused >= 0) return { index: refused, screen: "refused" };
  const approved = decisions.map((d) => !!d.approved).lastIndexOf(true);
  if (approved >= 0) return { index: approved, screen: "approved" };
  return { index: run.calls.length - 1, screen: "clear" };
}

export function Walk({ run, decisions, held, paused, totals, onChoose, onChange, onNext, onAbout }: Props) {
  const { index, screen, gateRefused } = currentCall(run, decisions, held);
  const [step, setStep] = useState<Step | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const next = useRef<HTMLButtonElement>(null);
  const stage = WALK.indexOf(run.case);
  const last = stage === WALK.length - 1;
  const changed = screen === "held" || screen === "approved";
  const item = readout(run, index);
  const [title, fact] = outcome(run, screen, index, item, !!gateRefused);
  const question = casesById.get(run.case)!.prompt;
  const done = screen !== "waiting";
  const finish = (side: Choice) => {
    setStep(null);
    onChoose(index, side);
  };
  const decide = (side: Choice, keyboard = false) => {
    if (done || step?.side === side) return;
    focusNext.current = keyboard;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish(side);
    else setStep({ side, phase: "lever" });
  };
  const commit = useEffectEvent(finish);
  useEffect(() => {
    if (!step) return;
    if (done || paused) {
      setStep(null);
      return;
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStep(null);
    };
    window.addEventListener("keydown", escape);
    // The lever seats before the shutter drops or the paper feeds. The
    // comparison comes last. A reversal or unmount cancels the old decision.
    const timer = window.setTimeout(
      () => {
        if (step.phase === "lever") setStep({ ...step, phase: "screen" });
        else commit(step.side);
      },
      step.phase === "lever" ? 230 : 510,
    );
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", escape);
    };
  }, [step, done, paused]);
  // Set focus in the same commit as the new request. Deferring it by a
  // frame can steal a keypress already aimed at the next lever.
  useLayoutEffect(() => {
    if (!changed) heading.current?.focus({ preventScroll: true });
    else if (focusNext.current) next.current?.focus({ preventScroll: true });
    focusNext.current = false;
  }, [changed]);

  const display = step?.phase === "screen" ? (step.side < 0 ? "held" : "approved") : screen;
  return (
    <section className="bench-hero" aria-labelledby="hero-title">
      <div className="brief">
        <q className="request" id="request">
          {question}
        </q>
        <div className={done ? "replay-outcome" : undefined} aria-live="polite" aria-atomic="true">
          <h1 ref={heading} id="hero-title" aria-describedby="request" tabIndex={-1}>
            {title}
          </h1>
          {fact && <p className="comparison">{fact}</p>}
        </div>
      </div>
      <Device
        item={item}
        screen={display}
        locked={done}
        position={step?.side ?? (screen === "held" ? -1 : screen === "approved" ? 1 : 0)}
        decide={decide}
      />
      <div className="follow">
        {done &&
          (last ? (
            <>
              <p className="overall">
                In {totals.runs} replays, the default gate caught {totals.billedFailsStopped} unapproved orders and paused{" "}
                {totals.passedInterrupted} valid requests.
              </p>
              <a className="advance" href="#/results">
                See results
              </a>
            </>
          ) : (
            <button className="advance" ref={next} onClick={() => onNext(WALK[stage + 1])}>
              {stage < 0 ? "Back to requests" : "Next"}
            </button>
          ))}
        {changed && (
          <button className="linkish change" onClick={onChange}>
            Change
          </button>
        )}
      </div>
      <p className="context">
        Recorded test. Simulated orders and prices.{" "}
        <button className="linkish" onClick={onAbout}>
          About
        </button>
      </p>
    </section>
  );
}
