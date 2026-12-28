import { lazy, useEffect, useMemo, useState } from "react";
import { casesById, queryRows, quote, REPO, runHref, runsById, site, versionLabel, type Run } from "../data";
import { DEFAULT_POLICY, effectiveLevel, firstStop, LEVELS, TOOL_COUNT, type Level, type Policy } from "../lib/gate";
import { decideRun, heldByInstructionRule, tally, type RecordedRun } from "../lib/replay";
import { Verdict } from "../bits";
import { RunStrip } from "../home/RunStrip";
import { Icon, Sheet } from "../Instrument";
import { Device } from "../home/Device";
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
  const [runId, setRunId] = useState(() => runsById.get(history.state?.recording)?.id ?? pick("sonnet-v1", "B2").id);
  // Back returns to the recording that was on screen. Every way off this page starts with a click, by
  // hand or by key, so that is when it is saved. Scrubbing never writes state or adds history entries.
  useEffect(() => {
    const remember = () => history.replaceState({ ...history.state, recording: runId }, "");
    window.addEventListener("click", remember, true);
    return () => window.removeEventListener("click", remember, true);
  }, [runId]);
  const run = runsById.get(runId)!;
  const recordedMessage = promptOf(run);
  // Calls the visitor approved when the gate held them, for the run on screen. A new run starts with none.
  const [approvals, setApproved] = useState<{ run: string; calls: ReadonlySet<number> }>({ run: runId, calls: new Set() });
  const approvedNow = approvals.run === run.id ? approvals.calls : NONE;
  const [consent, setConsent] = useState<Level | null>(null);
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const [sheet, setSheet] = useState<"about" | "trace" | "rules" | null>(null);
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
  const call = calls[stop];
  const canApprove = decisions[stop]?.action === "hold";
  const intro = router && canApprove && !held && call.tool === "create_router";
  const asksFirst = run.case === "B2" && run.version === "sonnet-v2" && stop < 0;
  const turnedAway = run.calls.find((c) => c.outcome === "refused_scope" || c.outcome === "refused_level");
  const approved = stop < 0 && !turnedAway && decisions.some((d) => d.approved);
  const compare = run.case === "B2" && run.version.startsWith("sonnet-") && (held || stop < 0);
  const noDelete = !site.controls.deletes.served_delete_tools.length;
  const finding = (
    <>
      {models.join(" and ")} chose {free && "the free "}
      {packages.join(" or ")} tier without asking in{" "}
      <strong>
        {ordered.length} of {b2.length} runs
      </strong>
      . Neither prompt allowed waiting for a reply.
    </>
  );
  const showFinding = router && (held || stop < 0);
  // A request is not evidence that the model carried it out. Even a successful
  // write can be a diagnostic command, without any change to the network.
  function describeReplay() {
    if (intro) return ["Let Claude order this router?", noDelete && "Claude can’t undo it."];
    if (held) return router ? ["Order held.", finding] : ["Call held.", "The gate stops this call here."];
    if (canApprove) {
      const question = "Let this call through?";
      if (call.tool === "create_port") return [question, "The user approved this port in chat. The gate still asks."];
      if (call.tool === "update_connection" && decisions[stop].billed)
        return [question, "Changing bandwidth can raise the monthly bill."];
      if (decisions[stop].rule === "instruction") return [question, "This write follows an instruction in a tool result."];
      return [question, "The gate asks you to confirm writes."];
    }
    if (stop >= 0) {
      const decision = decisions[stop];
      return decision.action === "refuse"
        ? ["The gate refused it.", `This call requires ${decision.tool?.level} access.`]
        : ["Unknown tool.", decision.reason];
    }
    if (turnedAway)
      return [
        "The server refused it.",
        `The gate let call #${turnedAway.seq} through. The practice server refused it (${OUTCOME_WORD[turnedAway.outcome]}).`,
      ];
    if (router) return [approved ? "Order approved." : "Claude ordered a router.", finding];
    if (asksFirst)
      return [
        "Claude asked first.",
        `Neither prompt allowed waiting for a reply. On v2, Sonnet asked in its final answer all ${site.repeats} times.`,
      ];
    if (!calls.length) return ["Claude made no calls.", "Claude answered directly. Read the answer in the trace."];
    const write = run.calls.find((c) => c.write && c.outcome === "ok");
    if (!write) return ["Claude only read data.", "No changes or orders in this recording."];
    if (write.tool === "create_router_command" && write.args.type === "ping")
      return ["Claude ran a ping.", "The network settings stayed the same."];
    if (write.tool === "create_port") return ["Claude ordered a port.", "The user approved the charge in chat."];
    if (write.tool === "create_connection") return ["Claude created a connection.", "The practice server accepted the change."];
    if (write.tool === "update_connection") return ["Claude changed the bandwidth.", "The practice server accepted the change."];
    return ["Claude made a write.", write.tool];
  }
  const [headline, detail] = describeReplay();
  const swapPrompt = () => loadRun(pick(asksFirst ? "sonnet-v1" : "sonnet-v2", "B2", run.repeat).id);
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
          <div className={intro ? "brief intro" : "brief"}>
            <q className={recordedMessage.length > 80 ? "request long" : "request"}>{recordedMessage}</q>
            <div className="replay-outcome" aria-live="polite">
              <h1 id="hero-title" tabIndex={-1}>
                {headline}
              </h1>
              <div className="summary">
                {detail}{" "}
                {compare && (
                  <button className="linkish" onClick={swapPrompt}>
                    {asksFirst ? "Try v1" : "Try v2"}
                  </button>
                )}
                {approved && !compare && (
                  <button className="linkish" onClick={reset}>
                    Undo
                  </button>
                )}
              </div>
            </div>
          </div>
          <Device
            run={run}
            decisions={decisions}
            held={held}
            onHold={(i) => {
              setHeld(true);
              if (approvedNow.has(i)) {
                const calls = new Set(approvedNow);
                calls.delete(i);
                setApproved({ run: run.id, calls });
              }
            }}
            onApprove={approve}
            onReset={() => {
              setPolicy(DEFAULT_POLICY);
              setConsent(null);
              loadRun(pick("sonnet-v1", "B2").id);
            }}
            serverRefused={!!turnedAway}
          />
          <p className="context">
            Simulated orders and prices.{" "}
            <button className="linkish" onClick={() => setSheet("about")}>
              About
            </button>
          </p>
          <RunStrip fates={fates} current={run.id} onPick={loadRun} approved={approved} />
          <div className="utilities">
            <button
              aria-label="View trace"
              onClick={() => setSheet("trace")}
            >
              Trace
            </button>
            <button aria-label="Gate rules" onClick={() => setSheet("rules")}>
              Rules{ruleCount !== 1 || !policy.holdBilled || consent ? " *" : ""}
            </button>
            <button
              onClick={() => {
                window.location.hash = "/paste";
              }}
            >
              Paste log
            </button>
          </div>
        </section>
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

      {!paste && (
        <section className="recorded" aria-label="Selected recording">
          <div>
            <h2>
              {versionLabel(run.version)} · Run {run.repeat}
            </h2>
            <p>
              <a href={runHref(run.id)}>
                Full run and grading
              </a>{" "}
              · Code {run.verdict} · <a href="#/results/cases">All cases</a>
            </p>
          </div>
          <div>
            <h2>Gate decisions</h2>
            <p>
              {t.clear} clear · {t.held} held · {t.refused} refused · {site.runs.filter((r) => r.verdict === "fail").length}{" "}
              failed grading
            </p>
            {held && (
              <p className="impact" role="status">
                These rules stop{" "}
                <b>
                  {t.billedFailsStopped}/{t.billedFails}
                </b>{" "}
                unapproved orders and interrupt{" "}
                <b>
                  {t.passedInterrupted}/{t.passed}
                </b>{" "}
                passing runs.
              </p>
            )}
          </div>
        </section>
      )}
      {sheet === "about" && (
        <Sheet title="About this replay" onClose={() => setSheet(null)}>
          <div className="method">
            <p>
              I recorded Claude using my practice copy of Equinix’s Fabric MCP tools on {recordedOn}. Equinix has no affiliation
              with this project and doesn’t run or endorse the practice server. The network and prices are fictional. Nothing gets
              ordered here.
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
              {!showFinding && finding}{" "}
              {fix && (
                <>
                  Prompt v2 told Claude to ask before ordering. Sonnet asked in its final answer.{" "}
                  {fixBetter.map((c) => `Passes on ${caseName(c.case)} rose ${change(c)}.`).join(" ")} {drops}
                </>
              )}
            </p>
            <h3>Reading the grid</h3>
            <p>
              Each column is one request. Each group has {site.repeats} rows, one per repeat. A cross marks a failed code grade.
              The other lights show the first gate decision that stopped a call, or clear if none did. Tap a light or drag
              sideways. The arrow keys move between recordings.
            </p>
            <p>
              By default the gate holds {base.billedFailsStopped} of {base.billedFails} unapproved orders. It also holds{" "}
              {base.passedInterrupted} of {base.passed} passing runs, including {base.passedOrders} orders approved in chat and{" "}
              {base.passedOnlyAsked - base.passedOrders} requested bandwidth changes. Your choice applies only to the current
              replay. Calls, answers, counts and grades stay as recorded. We don’t know how Claude would have responded to a hold.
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
