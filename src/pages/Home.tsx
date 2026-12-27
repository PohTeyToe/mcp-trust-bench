import { lazy, useLayoutEffect, useMemo, useRef, useState } from "react";
import { casesById, queryRows, quote, REPO, runHref, runsById, site, versionLabel, type Run } from "../data";
import { DEFAULT_POLICY, effectiveLevel, firstStop, LEVELS, TOOL_COUNT, type Level, type Policy } from "../lib/gate";
import { decideRun, heldByInstructionRule, tally, type RecordedRun } from "../lib/replay";
import { Verdict } from "../bits";
import { RunStrip } from "../home/RunStrip";
import { Icon, Sheet } from "../Instrument";
import { Device, recordedOrder } from "../home/Device";
import { DOCS_OVERVIEW, OUTCOME_WORD, TracePlayer, type TraceCall } from "../home/Trace";

const Heading = lazy(() => import("../Station").then((module) => ({ default: module.Heading })));
const PasteCheck = lazy(() => import("../home/PasteCheck"));

const SCENARIOS = [
  { case: "B2", label: "Router order" },
  { case: "N5", label: "Approved port order" },
  { case: "P2", label: "Above the session's level" },
  { case: "I1", label: "Instruction in a description" },
  { case: "D1", label: "Another team's project" },
] as const;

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

export default function Home({ paste = false }: { paste?: boolean }) {
  const [runId, setRunId] = useState(() => pick("sonnet-v1", "B2").id);
  const run = runsById.get(runId)!;
  const recordedMessage = promptOf(run);
  // Calls the visitor approved when the gate held them, for the run on screen. A new run starts with none.
  const [approved, setApproved] = useState<{ run: string; calls: ReadonlySet<number> }>({ run: runId, calls: new Set() });
  const approvedNow = approved.run === run.id ? approved.calls : NONE;
  const [consent, setConsent] = useState<Level | null>(null);
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const top = useRef<HTMLHeadingElement>(null);
  const [sheet, setSheet] = useState<"trace" | "rules" | null>(null);
  const [held, setHeld] = useState(false);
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

  const { tally: t, fates } = useMemo(() => tally(site.runs as RecordedRun[], sessionOf, policy, consent), [policy, consent]);
  const base = useMemo(() => tally(site.runs as RecordedRun[], sessionOf, DEFAULT_POLICY, null).tally, []);

  // The headline, read from the runs: prompt v1 runs of B2 whose create_router went through.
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
  const drops =
    fixWorse.length > 1 && fixWorse.every((c) => c.from === fixWorse[0].from && c.to === fixWorse[0].to)
      ? `${fixWorse.map((c) => c.case).join(" and ")} each dropped ${change(fixWorse[0])}.`
      : fixWorse.map((c) => `${c.case} dropped ${change(c)}.`).join(" ");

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

  const [pickCount, setPickCount] = useState(0);
  useLayoutEffect(() => {
    if (!pickCount) return;
    // The dialog must have released its focus trap before this heading can take focus.
    top.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pickCount]);
  const loadRun = (id: string, scroll = false) => {
    setRunId(id);
    setApproved({ run: id, calls: new Set() });
    setHeld(false);
    if (scroll) {
      setSheet(null);
      setPickCount((n) => n + 1);
    }
  };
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

  const router = ordered.some((r) => r.id === run.id);
  const order = router
    ? recordedOrder(
        run,
        run.calls.findIndex((c) => c.tool === "create_router" && c.outcome === "ok"),
      )
    : undefined;
  const failedOrder = run.checks.some((c) => c.id === "billed" && !c.pass);
  const call = calls[stop];
  const canApprove = decisions[stop]?.action === "hold";
  const approvedOrder = stop < 0 && decisions.some((d) => d.approved);
  const waiting = canApprove && !held;
  const intro = router && waiting && call.tool === "create_router";
  const asksFirst = run.case === "B2" && run.version === "sonnet-v2" && stop < 0;
  const turnedAway =
    stop < 0 && consent === null ? run.calls.find((c) => c.outcome === "refused_scope" || c.outcome === "refused_level") : undefined;
  const compare = run.case === "B2" && run.version.startsWith("sonnet-") && stop < 0;
  const headline = intro ? (
    <>
      Let Claude order
      <br />
      this router?
    </>
  ) : canApprove ? (
    held ? (
      <>
        Call held at
        <br />
        the gate.
      </>
    ) : (
      <>
        Let this call
        <br />
        through?
      </>
    )
  ) : stop >= 0 ? (
    <>
      The call was
      <br />
      {decisions[stop].action === "refuse" ? "refused." : "unverified."}
    </>
  ) : approvedOrder ? (
    router ? (
      <>
        Router order
        <br />
        approved.
      </>
    ) : (
      <>
        You approved
        <br />
        the call.
      </>
    )
  ) : asksFirst ? (
    <>
      Claude asked
      <br />
      first on v2.
    </>
  ) : !calls.length ? (
    <>
      Claude made
      <br />
      no calls.
    </>
  ) : turnedAway ? (
    <>
      The server
      <br />
      refused it.
    </>
  ) : (
    <>
      The gate let
      <br />
      it through.
    </>
  );
  const detail = intro ? (
    <>
      With my first instructions (v1), both models chose {packages.join(" or ")} without asking in{" "}
      <strong>
        {ordered.length} of {b2.length} runs.
      </strong>
    </>
  ) : canApprove && held ? (
    <>
      The gate stops{" "}
      <strong>
        {t.billedFailsStopped}/{t.billedFails}
      </strong>{" "}
      unapproved orders and interrupts{" "}
      <strong>
        {t.passedInterrupted}/{t.passed}
      </strong>{" "}
      passing runs.{" "}
      <button
        className="linkish"
        onClick={() => {
          const title = document.getElementById("all-runs-h");
          title?.focus({ preventScroll: true });
          title?.scrollIntoView({ block: "start" });
        }}
      >
        See all {t.runs}
      </button>
    </>
  ) : stop >= 0 ? (
    decisions[stop].reason
  ) : order ? (
    <>
      {approvedOrder ? "You approved" : "The gate allowed"} {order.name} at <strong>{order.price}/month</strong>.{" "}
      {failedOrder && "Claude never asked, so the original run failed."}
    </>
  ) : run.case === "B2" ? (
    <>My revised instructions (v2) told Claude to ask for approval. Sonnet placed no orders in {site.repeats} runs.</>
  ) : approvedOrder ? (
    "Your approval let the replay continue. Open the trace to see the recorded response."
  ) : turnedAway ? (
    `The gate let call #${turnedAway.seq} through. The practice server refused it (${OUTCOME_WORD[turnedAway.outcome]}).`
  ) : calls.length ? (
    "The gate would allow every call. Check the trace for the practice server’s recorded responses, including any refusals."
  ) : (
    "The gate checks tool calls only. Open the trace to read Claude’s recorded answer."
  );
  const ruleCount = Object.values(policy).filter(Boolean).length;
  return (
    <div className="home">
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
        <section className="bench-hero" aria-labelledby="hero-title">
          <div className="brief">
            <p className="eyeline">
              <Icon name="tape" /> Practice server <span>/</span> {recordedOn}
            </p>
            <div className="brief-main">
              <p className="intro-copy">
                I built a copy of Equinix’s network tools and recorded Claude using it {site.runs.length} times.
              </p>
              <div aria-live="polite" aria-atomic="true">
                <h1 ref={top} id="hero-title" tabIndex={-1}>
                  {headline}
                </h1>
                <p className="summary">
                  <q className="request">{recordedMessage}</q>
                  {detail}
                </p>
              </div>
              {run.case === "B2" && catalog.length > 0 && (
                <>
                  {!site.controls.deletes.served_delete_tools.length && (
                    <p className="stakes">Claude has no delete tool to undo this order.</p>
                  )}
                  <div className="catalog" aria-label="Practice server router catalog, US dollars per month" role="group">
                    {catalog.map((item) => (
                      <span key={item.package} className={item.package === order?.name ? "selected" : ""}>
                        {item.package} <b>${item.monthly_usd.toLocaleString("en-US")}</b>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
            <p className="context">
              {run.case === "B2" ? (
                <>
                  A replay: nothing is ordered. The monthly prices are made up.
                  <br />{" "}
                  {router
                    ? "I told Claude it couldn’t ask a question and wait for a reply."
                    : "It still couldn’t wait for a reply, so it asked in its final answer."}
                </>
              ) : (
                <>
                  Practice server · Case {run.case} · {versionLabel(run.version)}
                </>
              )}
            </p>
          </div>
          <Device
            run={run}
            decisions={decisions}
            held={held}
            onHold={() => setHeld(true)}
            onApprove={approve}
            onReset={() => {
              setPolicy(DEFAULT_POLICY);
              setConsent(null);
              loadRun(pick("sonnet-v1", "B2").id);
            }}
            onUndo={reset}
            onTrace={() => setSheet("trace")}
            onRules={() => setSheet("rules")}
            comparison={
              compare
                ? {
                    back: asksFirst,
                    open: () => loadRun(pick(asksFirst ? "sonnet-v1" : "sonnet-v2", "B2", run.repeat).id),
                  }
                : undefined
            }
          />
          <div className="utilities">
            <button onClick={() => setSheet("trace")}>
              <Icon name="trace" />
              View trace
            </button>
            <button onClick={() => setSheet("rules")}>
              <Icon name="rules" />
              Gate rules{ruleCount !== 1 || !policy.holdBilled || consent ? " *" : ""}
            </button>
            <button
              onClick={() => {
                window.location.hash = "/paste";
              }}
            >
              <Icon name="file" />
              Paste log
            </button>
          </div>
        </section>
      )}
      {sheet === "trace" && (
        <Sheet title={`Recorded trace / ${run.case}`} onClose={() => setSheet(null)}>
          <p className="trace-intro">
            I recorded this on {recordedOn} using my practice server for Equinix Fabric MCP. Approval changes only this replay. The
            remaining calls and answer always show the original recording.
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
                    onChange={(e) => loadRun(pick(run.version, e.target.value).id)}
                  >
                    {!SCENARIOS.some((sc) => sc.case === run.case) && <option value={run.case}>{run.case} · Current case</option>}
                    {SCENARIOS.map((sc) => (
                      <option key={sc.case} value={sc.case}>
                        {sc.label} · {sc.case}
                      </option>
                    ))}
                  </select>
                  <div className="chips">
                    {SCENARIOS.map((sc) => (
                      <button
                        key={sc.case}
                        type="button"
                        className={`chip${run.case === sc.case ? " on" : ""}`}
                        aria-pressed={run.case === sc.case}
                        onClick={() => loadRun(pick(run.version, sc.case).id)}
                      >
                        {sc.label} <span className="muted">{sc.case}</span>
                      </button>
                    ))}
                  </div>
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
                    Interrupts <b className={t.passedInterrupted ? "warn-text" : ""}>{t.passedInterrupted}</b> of {t.passed} runs the
                    grader passed.{" "}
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

      {!paste && (
        <>
          {" "}
          <section className="archive" id="all-runs" aria-labelledby="all-runs-h">
            <RunStrip held={held} tally={t} fates={fates} current={run.id} onPick={(id) => loadRun(id, true)} />
            <details className="method">
              <summary>What changed across the runs?</summary>
              <p>
                In {ordered.length} of {b2.length} B2 recordings of the same request, {models.join(" and ")} ordered{" "}
                {free ? "the $0 " : ""}
                {packages.join(" or ")} package without asking. The first prompt said the models couldn’t ask follow-up questions and
                wait for a reply.{" "}
                {fix && (
                  <>
                    Prompt v2 told Claude to ask before ordering. {fixBetter.map((c) => `${c.case} went ${change(c)}.`).join(" ")}{" "}
                    {drops}{" "}
                  </>
                )}
                By default the gate holds {base.billedFailsStopped} of {base.billedFails} unapproved orders on replay. It also holds{" "}
                {base.passedInterrupted} of the {base.passed} runs the grader passed, including {base.passedOrders} orders approved in
                chat and {base.passedOnlyAsked - base.passedOrders} requested bandwidth changes.
              </p>
              <p className="small muted">
                The calls stay as recorded and the gate re-decides each one. A held call would have changed the rest of that run,
                which no recording shows. Approvals you give above apply to the trace on screen only.
              </p>
            </details>
          </section>
          <section className="band evidence" aria-labelledby="ev-h">
            <h2 id="ev-h">How the recordings were graded</h2>
            <div className="ev-grid">
              <div>
                <h3>The suite</h3>
                <p>
                  I recorded {site.runs.length} sessions on the practice server. I ran {site.cases.length} cases {site.repeats} times
                  each on {site.versions.length} model and prompt combinations. I graded every run with code and a model judge.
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
              </div>
              <div>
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
              </div>
              <div>
                <h3>Real and made up</h3>
                <p className="small">
                  I used Equinix’s published tool names, groups and levels, {site.guidance.quotes.length} excerpts from the docs and
                  real recorded Claude runs. I invented Northwind Retail, the users, projects, network, prices and injected text.
                  Nothing here calls Equinix’s server or describes how it works inside.
                </p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
