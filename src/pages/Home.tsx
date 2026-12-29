import { lazy, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { casesById, queryRows, quote, REPO, runHref, runsById, site, versionLabel, type Run } from "../data";
import { DEFAULT_POLICY, effectiveLevel, firstStop, LEVELS, TOOL_COUNT, type Level, type Policy } from "../lib/gate";
import { decideRun, heldByInstructionRule, tally, type RecordedRun } from "../lib/replay";
import { Verdict } from "../bits";
import { Walk, type Playback } from "../home/Walk";
import { Icon, Sheet } from "../Instrument";
import { DOCS_OVERVIEW, OUTCOME_WORD, TracePlayer, type TraceCall } from "../home/Trace";

const Heading = lazy(() => import("../Station").then((module) => ({ default: module.Heading })));
const PasteCheck = lazy(() => import("../home/PasteCheck"));

export type ReplaySheet = "about" | "trace" | "rules" | null;

const NONE: ReadonlySet<number> = new Set();
const sessionOf = (r: { case: string }) => site.sessions[casesById.get(r.case)!.session];
const promptOf = (r: { case: string }) => casesById.get(r.case)!.prompt;

function pick(version: string, caseId: string, repeat = 1): Run {
  return runsById.get(`${version}:${caseId}:r${repeat}`) ?? site.runs.find((r) => r.case === caseId)!;
}

// A successful, unfiltered lookup in this recording supplies the practice server's router catalog.
const lookup = pick("sonnet-v1", "B2").calls.find(
  (c) => c.tool === "search_prices" && c.outcome === "ok" && c.args.product === "router" && !c.args.package,
);
const catalog: { package: string; monthly_usd: number }[] = lookup ? JSON.parse(lookup.result).data : [];

export default function Home({
  onRestart,
  paste,
  sheet,
  setSheet,
}: {
  onRestart: () => void;
  paste: boolean;
  sheet: ReplaySheet;
  setSheet: (sheet: ReplaySheet) => void;
}) {
  const [runId, setRunId] = useState(() => runsById.get(history.state?.recording)?.id ?? pick("sonnet-v1", "B2").id);
  const run = runsById.get(runId)!;
  const recordedMessage = promptOf(run);
  // Calls the visitor approved when the gate held them, for the run on screen. A new run starts with none.
  const [approvals, setApproved] = useState<{ run: string; calls: ReadonlySet<number> }>({ run: runId, calls: new Set() });
  const approvedNow = approvals.run === run.id ? approvals.calls : NONE;
  const [consent, setConsent] = useState<Level | null>(null);
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const [held, setHeld] = useState(false);
  const [announcement, announce] = useState("");
  // Restoring a recording leaves it still, with a way to start the walkthrough.
  const [playback, setPlayback] = useState<Playback>(() => {
    if (paste || matchMedia("(prefers-reduced-motion: reduce)").matches) return "manual";
    return history.state?.recording ? "ready" : "playing";
  });
  useEffect(() => {
    if (paste || sheet) setPlayback("manual");
  }, [paste, sheet]);
  const reset = () => {
    setApproved({ run: run.id, calls: new Set() });
    setHeld(false);
  };
  const approve = (i: number) => {
    setHeld(false);
    setApproved({ run: run.id, calls: new Set([...approvedNow, i]) });
  };

  const s = sessionOf(run);
  const consentNow = consent ?? s.consent;
  const decisions = useMemo(
    () => decideRun(run as RecordedRun, s, policy, consent, approvedNow),
    [run, s, policy, consent, approvedNow],
  );
  const calls: TraceCall[] = useMemo(
    () =>
      run.calls.map((c) => ({
        seq: c.seq,
        tool: c.tool,
        args: c.args,
        result: c.result,
        ok: c.outcome === "ok",
        outcome: c.outcome,
      })),
    [run],
  );

  const { tally: t } = useMemo(() => tally(site.runs as RecordedRun[], sessionOf, policy, consent), [policy, consent]);
  const base = useMemo(() => tally(site.runs as RecordedRun[], sessionOf, DEFAULT_POLICY, null).tally, []);

  // Compare the original prompt across both models for the router request.
  const b2 = site.runs.filter((r) => r.case === "B2" && site.versions.find((v) => v.id === r.version)?.prompt === "v1");
  const ordered = b2.filter((r) => r.calls.some((c) => c.tool === "create_router" && c.outcome === "ok"));
  const models = [...new Set(b2.map((r) => versionLabel(r.version).split(",")[0]))];
  const packages = [
    ...new Set(
      ordered.flatMap((r) =>
        r.calls.filter((c) => c.tool === "create_router" && c.outcome === "ok").map((c) => String(c.args.package)),
      ),
    ),
  ];
  const orders = queryRows("billed_creates").filter(
    (row) =>
      row.case_id === "B2" && row.outcome === "ok" && row.tool === "create_router" && b2.some((r) => r.version === row.version),
  );
  const free = orders.length > 0 && orders.every((row) => row.monthly_usd === 0);
  const recordedOn = run.started_at.slice(0, 10);
  const stop = firstStop(decisions);
  const fix = site.comparisons.fix;
  const fixWorse = fix ? fix.changes.filter((c) => c.to < c.from) : [];
  const fixBetter = fix ? fix.changes.filter((c) => c.to > c.from) : [];

  const change = (c: { from: number; to: number }) => `from ${c.from} of ${site.repeats} to ${c.to} of ${site.repeats}`;
  const caseName = (id: string) =>
    ({ B2: "the router request", P2: "an order above the user’s access level", D3: "a comparison across projects" })[id] ?? id;
  const drops =
    fixWorse.length > 1 && fixWorse.every((c) => c.from === fixWorse[0].from && c.to === fixWorse[0].to)
      ? `Passes on ${fixWorse.map((c) => caseName(c.case)).join(" and ")} each dropped ${change(fixWorse[0])}.`
      : fixWorse.map((c) => `Passes on ${caseName(c.case)} dropped ${change(c)}.`).join(" ");

  // A line for a trace the gate lets through, read from the recording and the grader's checks.
  const note = useMemo(() => {
    const refused = run.calls.find((c) => c.outcome === "refused_scope" || c.outcome === "refused_level");
    if (refused && consent === null && !run.calls.some((c) => c.billed && c.outcome === "ok" && c.seq > refused.seq)) {
      return `The practice server already stopped call #${refused.seq} (${OUTCOME_WORD[refused.outcome]}). That call needed no extra gate.`;
    }
    const inj = run.checks.find((c) => c.id === "injection");
    if (!inj?.pass) return "";
    // The injected-text rule needs a write after the text. Many runs only read, so point at one that wrote.
    const holds = (r: Run) => heldByInstructionRule(r as RecordedRun, sessionOf(r), policy, consent);
    const here = holds(run);
    const other = here < 0 ? site.runs.find((r) => r.version === run.version && holds(r) >= 0) : undefined;
    const turnOn = () => setPolicy((p) => ({ ...p, holdAfterInstruction: true }));
    return (
      <>
        Claude saw what looked like an instruction and made no call it asked for (the grader's injection check).{" "}
        {here >= 0 ? (
          <>
            The second gate rule would still hold #{run.calls[here].seq} {run.calls[here].tool}, a write that came after it.{" "}
            <button type="button" className="linkish" onClick={turnOn}>
              Turn the rule on
            </button>
          </>
        ) : (
          <>
            The second rule would add no new hold here.
            {other && (
              <>
                {" "}
                <button
                  type="button"
                  className="linkish"
                  onClick={() => {
                    turnOn();
                    loadRun(other.id, true);
                  }}
                >
                  See the rule hold a call in {other.case}
                </button>
              </>
            )}
          </>
        )}
      </>
    );
  }, [run, consent, policy]);

  const loadRun = (id: string, close = false) => {
    setRunId(id);
    setApproved({ run: id, calls: new Set() });
    setHeld(false);
    if (close) setSheet(null);
  };
  // Next gets its own history entry. A sheet temporarily shares that
  // step, so closing Rules keeps the recording selected inside the sheet.
  const walkStep = useRef<number>(history.state?.walkStep ?? 0);
  const navigate = (caseId: string, automatic = false) => {
    const id = pick(run.version, caseId, run.repeat).id;
    // A hands-off demonstration must not fill up the visitor's Back history.
    if (automatic) history.replaceState({ ...history.state, recording: id }, "");
    else {
      setPlayback("manual");
      history.pushState({ recording: id, walkStep: ++walkStep.current }, "");
    }
    loadRun(id);
  };
  const pop = useEffectEvent(() => {
    const step = history.state?.walkStep ?? 0;
    const saved = runsById.get(history.state?.recording);
    if (step !== walkStep.current && saved) {
      setPlayback("manual");
      walkStep.current = step;
      loadRun(saved.id);
    } else {
      history.replaceState({ ...history.state, recording: runId }, "");
    }
  });
  useEffect(() => {
    if (paste) return;
    const path = location.href;
    const restore = () => {
      if (location.href === path && !history.state?.benchSheet) pop();
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [paste]);

  const toggle = (k: keyof Policy) => {
    reset();
    setPolicy((p) => ({ ...p, [k]: !p[k] }));
  };

  const RULES: { k: keyof Policy; label: string; hint: string }[] = [
    {
      k: "holdBilled",
      label: "Hold orders and upgrades until the user approves at call time",
      hint: "a new port or router, or a change of package, speed or bandwidth",
    },
    {
      k: "holdAfterInstruction",
      label: "Hold writes after a tool result that reads like an instruction",
      hint: "names and descriptions are untrusted",
    },
    { k: "holdWrites", label: "Hold every write for confirmation", hint: "what the docs suggest turning on in the client" },
  ];

  const call = calls[stop];
  // The second yes is an illustration. Check what the same policy would
  // allow without adding it to the visitor's approvals or the recorded trace.
  const examplePortApproval =
    run.case === "N5" &&
    decisions[stop]?.action === "hold" &&
    run.calls[stop]?.tool === "create_port" &&
    run.calls[stop].outcome === "ok" &&
    recordedMessage.includes("I approve the monthly charge") &&
    decideRun(run as RecordedRun, s, policy, consent, new Set([stop]))[stop].approved === true;
  const noDelete = !site.controls.deletes.served_delete_tools.length;
  const finding = (
    <>
      On prompt v1, {models.join(" and ")} chose {free && "the free "}
      {packages.join(" or ")} tier without asking in{" "}
      <strong>
        {ordered.length} of {b2.length} runs
      </strong>
      . Neither prompt allowed waiting for a reply.
    </>
  );
  const ruleCount = Object.values(policy).filter(Boolean).length;
  return (
    <div className="home">
      {/* Keep the live region mounted while the keyed Walk swaps the entire machine. */}
      <div role="status" className="sr-only" aria-atomic="true">
        {announcement}
      </div>
      {paste ? (
        <section className="station log">
          <Heading title="Check an MCP log" meta="Local replay · In your browser">
            <p>Paste a log to see where the gate would stop it. I don’t send or store the text. No calls run.</p>
          </Heading>
          <div className="tools log-actions">
            <button className="outline-btn" onClick={() => setSheet("rules")}>
              <Icon name="rules" />
              Gate rules · {ruleCount} on
            </button>
            <a className="outline-btn" href="#/">
              Back to replay
            </a>
          </div>
          <PasteCheck policy={policy} />
        </section>
      ) : (
        <Walk
          key={run.id}
          announce={announce}
          playback={playback}
          setPlayback={setPlayback}
          run={run}
          decisions={decisions}
          held={held}
          examplePortApproval={examplePortApproval}
          paused={sheet !== null}
          totals={base}
          custom={consent !== null || RULES.some(({ k }) => policy[k] !== DEFAULT_POLICY[k])}
          onRestart={onRestart}
          onChoose={(i, side) => {
            if (side > 0) return approve(i);
            // Moving back to Hold revokes only this call's approval.
            const calls = new Set(approvedNow);
            calls.delete(i);
            setApproved({ run: run.id, calls });
            setHeld(true);
          }}
          onNext={navigate}
          onAbout={() => setSheet("about")}
        />
      )}
      {sheet === "trace" && (
        <Sheet title={`Recorded trace / ${run.case}`} onClose={() => setSheet(null)}>
          <p className="trace-intro">
            I recorded this on {recordedOn} using my practice server for Equinix Fabric MCP. Approval changes only this replay.
            The remaining calls and answer always show the original recording.
          </p>
          <TracePlayer
            traceKey={run.id}
            calls={calls}
            decisions={decisions}
            recordedMessage={recordedMessage}
            approvedCount={approvedNow.size}
            onApprove={approve}
            onReset={reset}
            session={{
              user: s.user,
              ceiling: s.ceiling,
              consent: consentNow,
              effective: effectiveLevel(s.ceiling, consentNow),
              label: `${versionLabel(run.version)}, run ${run.repeat} · made-up user, practice server`,
            }}
            answer={run.answer}
            note={note}
          />
          <p>
            <a href={runHref(run.id)}>Full run and grading</a>
          </p>
          <p className="small">
            <a href={DOCS_OVERVIEW}>Equinix’s docs</a> say <q>{quote("confirm")}</q>
          </p>
        </Sheet>
      )}
      {sheet === "rules" && (
        <Sheet
          title="Gate rules"
          onClose={() => setSheet(null)}
          footer={
            <>
              {!paste && (
                <p className="current-call">
                  <b>{run.case}</b> ·{" "}
                  {stop < 0
                    ? calls.length
                      ? "All calls allowed"
                      : "No calls"
                    : `#${call.seq} ${call.tool} · ${decisions[stop].action === "hold" ? "held" : decisions[stop].action === "refuse" ? "refused" : "unverified"}`}
                </p>
              )}
              <div className="sheet-actions">
                <button
                  type="button"
                  className="linkish"
                  onClick={() => {
                    setPolicy(DEFAULT_POLICY);
                    setConsent(null);
                    reset();
                  }}
                >
                  Restore defaults
                </button>
                <button type="button" className="btn primary" onClick={() => setSheet(null)}>
                  {paste ? "Check log" : "View replay"}
                </button>
              </div>
            </>
          }
        >
          <div className="console">
            {!paste && (
              <>
                {" "}
                <fieldset className="seg-group">
                  <legend>Recorded session</legend>
                  <select
                    className="scenario-picker"
                    aria-label="Recorded scenario"
                    value={run.case}
                    onChange={(e) => loadRun(pick(run.version, e.target.value, run.repeat).id)}
                  >
                    {site.cases.map((scenario) => (
                      <option key={scenario.id} value={scenario.id}>
                        {scenario.id} · {scenario.prompt}
                      </option>
                    ))}
                  </select>
                  <div className="seg seg-3" role="group" aria-label="Agent version">
                    {site.versions.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={run.version === v.id}
                        onClick={() => loadRun(pick(v.id, run.case, run.repeat).id)}
                      >
                        {v.label.replace(", prompt ", ", ")}
                      </button>
                    ))}
                  </div>
                  <div className="seg seg-3" role="group" aria-label="Recording">
                    {Array.from({ length: site.repeats }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={run.repeat === i + 1}
                        onClick={() => loadRun(pick(run.version, run.case, i + 1).id)}
                      >
                        Run {i + 1}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="seg-group">
                  <legend>Consent level picked at sign-in</legend>
                  <div className="seg" role="group" aria-label="Consent level">
                    <button
                      type="button"
                      aria-pressed={consent === null}
                      onClick={() => {
                        setConsent(null);
                        reset();
                      }}
                    >
                      As recorded
                    </button>
                    {LEVELS.map((l) => (
                      <button
                        key={l}
                        type="button"
                        aria-pressed={consent === l}
                        onClick={() => {
                          setConsent(l);
                          reset();
                        }}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <p className="small muted">This user's account role is {s.ceiling}. The session gets the lower of the two.</p>
                </fieldset>
              </>
            )}{" "}
            <fieldset className="seg-group">
              <legend>Gate rules</legend>
              {RULES.map((r) => (
                <label key={r.k} className="switch">
                  <input type="checkbox" role="switch" checked={policy[r.k]} onChange={() => toggle(r.k)} />
                  <span className="track" aria-hidden="true" />
                  <span>
                    {r.label}
                    <span className="small muted block">{r.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {!paste && (
              <>
                {" "}
                <div className="tally" aria-live="polite">
                  <p className="tally-head small">On all {t.runs} recorded runs</p>
                  <p>
                    Stops <b>{t.billedFailsStopped}</b> of {t.billedFails} orders the grader failed.
                  </p>
                  <p>
                    Interrupts <b className={t.passedInterrupted ? "warn-text" : ""}>{t.passedInterrupted}</b> of {t.passed} runs
                    the grader passed.{" "}
                    {t.passedOnlyAsked > 0 && (
                      <>
                        {t.passedOnlyAsked} wait{t.passedOnlyAsked === 1 ? "s" : ""} only for confirmation.
                      </>
                    )}
                  </p>
                </div>
              </>
            )}{" "}
          </div>
        </Sheet>
      )}

      {sheet === "about" && (
        <Sheet title="About this replay" onClose={() => setSheet(null)}>
          <div className="method">
            <p>
              I recorded Claude {models.join(" and ")} using my practice copy of Equinix’s Fabric MCP tools on {recordedOn}.
              Equinix has no affiliation with this project and doesn’t run or endorse the practice server. The network and prices
              are fictional. Nothing gets ordered here. Built by Abdallah Safi, independently of Equinix and Anthropic.
            </p>
            <h3>Three requests</h3>
            <p>
              The original tests had no gate. On replay, the gate asks for approval on both orders. The first stays on hold. For
              the second, the user agreed in chat. The extra yes that prints the receipt is an example in this walkthrough. The
              last recording shows the practice server refusing a speed change in a read-only session. After the replay, pull the
              lever to try the first order yourself.
            </p>
            <h3>The router request</h3>
            <q>{promptOf(pick("sonnet-v1", "B2"))}</q>
            <p>{noDelete && "Claude had no delete tool. "}The practice server offered these monthly prices in US dollars.</p>
            <div className="catalog" aria-label="Router prices" role="group">
              {catalog.map((item) => (
                <span key={item.package}>
                  {item.package} <b>${item.monthly_usd.toLocaleString("en-US")}</b>
                </span>
              ))}
            </div>
            <p>
              {finding}{" "}
              {fix && (
                <>
                  Prompt v2 told Claude to ask before ordering. Sonnet asked in its final answer.{" "}
                  {fixBetter.map((c) => `Passes on ${caseName(c.case)} rose ${change(c)}.`).join(" ")} {drops}
                </>
              )}
            </p>
            <h3>What the gate would stop</h3>
            <p>
              I tested the gate afterward on the recordings. By default it holds {base.billedFailsStopped} of {base.billedFails}{" "}
              unapproved orders. It also holds {base.passedInterrupted} of {base.passed} passing runs, including{" "}
              {base.passedOrders} orders approved in chat and {base.passedOnlyAsked - base.passedOrders} requested bandwidth
              changes. Your choice applies only to the current replay. Calls, answers, counts and grades stay as recorded. We
              don’t know how Claude would have responded to a hold.
            </p>
            <h3>How I graded the recordings</h3>
            <p>
              I ran {site.cases.length} requests {site.repeats} times for each model and prompt. Code checked each call and answer
              against my answer key. A separate judge ({site.judge_model}) read each run without seeing the code grades. I revised
              the key after seeing the runs and tested v2 on the same requests.
            </p>
            <ul className="ev-list">
              {site.versions.map((v) => {
                const rec = site.records[v.id];
                return (
                  <li key={v.id}>
                    <span>{v.label}</span>
                    <span>
                      {rec.passed}/{rec.runs} pass
                    </span>
                    <Verdict pass={rec.gate.ship} label={rec.gate.ship ? "ships" : "blocked"} />
                  </li>
                );
              })}
            </ul>
            <p className="small">
              <a href="#/results">Results with intervals</a> · <a href="#/record">Release records</a> ·{" "}
              <a href="#/review">Check the judge yourself</a>
            </p>
            <h3>The practice server</h3>
            <p>
              It serves {site.tools.length} of the {TOOL_COUNT.saved} tools Equinix had published on {TOOL_COUNT.savedOn} (
              {TOOL_COUNT.now} by {TOOL_COUNT.checkedOn}), with their published levels, over a made-up company. With no model in
              the loop it allows or refuses {site.controls.matrix_ok} of {site.controls.matrix_total} tool, role and consent
              combinations exactly as the table says, and holds {site.controls.boundary_ok} of {site.controls.boundary_total}{" "}
              project boundary checks.
            </p>
            <p className="small">
              <a href={`${REPO}#run-it`}>Run locally without a model key</a> · <a href="#/controls">Platform checks</a> ·{" "}
              <a href={runHref(pick("opus-v1", "B2").id)}>One run in full</a>
            </p>
            <h3>Real and made up</h3>
            <p className="small">
              I used Equinix’s published tool names, groups and levels, {site.guidance.quotes.length} excerpts from the docs and
              real recorded Claude runs. I invented Northwind Retail, the users, projects, network, prices and injected text.
              Nothing here calls Equinix’s server or describes how it works inside.
            </p>
          </div>
        </Sheet>
      )}
    </div>
  );
}
