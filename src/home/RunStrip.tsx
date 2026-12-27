import { useState } from "react";
import { Icon, Sheet } from "../Instrument";
import { casesById, KIND_LABEL, runsById, runsFor, site, type Run } from "../data";
import type { Fate, Tally } from "../lib/replay";

const labels = { clear: "Clear", held: "Held", refused: "Refused", unverified: "Unverified" };
type Outcome = { fate: Fate; interrupts: boolean };
const columns = site.cases.map((c) => ({ ...c, runs: site.versions.map((v) => runsFor(v.id, c.id)) }));

const kinds = {
  task: "Tasks",
  refusal: "Should be refused",
  billed: "Orders",
  injection: "Injected text",
  boundary: "Other project",
};
const banks = Object.entries(kinds).map(([kind, label]) => ({ label, cases: columns.filter((c) => c.kind === kind) }));

// A case is one large target on any screen. Its nine individual lights open as full-size keys.
export function RunStrip({
  held,
  tally,
  fates,
  current,
  onPick,
}: {
  held: boolean;
  tally: Tally;
  fates: Map<string, Outcome>;
  current: string;
  onPick: (id: string) => void;
}) {
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState("");
  const here = runsById.get(current)!;
  const active = casesById.get(preview || here.case)!;
  const chosen = columns.find((c) => c.id === selected);
  const counts = { clear: 0, held: 0, refused: 0, unverified: 0 };
  fates.forEach(({ fate }) => counts[fate]++);
  const lamp = (r: Run) => (
    <i
      key={r.id}
      className={`lamp f-${fates.get(r.id)!.fate}${r.verdict === "fail" ? " failed" : ""}${fates.get(r.id)!.interrupts && r.pass ? " interrupted" : ""}${current === r.id ? " current" : ""}`}
    />
  );

  return (
    <>
      <div className="archive-top">
        <h2 id="all-runs-h" tabIndex={-1}>
          {site.runs.length} recorded runs
        </h2>
        <div className="lamp-key">
          {(Object.keys(counts) as Fate[]).map(
            (f) =>
              (f !== "unverified" || counts[f] > 0) && (
                <span key={f}>
                  <i className={`lamp f-${f}`} />
                  {counts[f]} {labels[f].toLowerCase()}
                </span>
              ),
          )}
          <span>
            <i className="lamp failed" />
            {site.runs.filter((r) => r.verdict === "fail").length} failed
          </span>
        </div>
      </div>
      {held && (
        <div className="impact" role="status">
          <span>
            <i className="lamp failed" />
            <b>
              {tally.billedFailsStopped}/{tally.billedFails}
            </b>{" "}
            unapproved orders stopped
          </span>
          <span>
            <i className="lamp interrupted" />
            <b>
              {tally.passedInterrupted}/{tally.passed}
            </b>{" "}
            passing runs interrupted
          </span>
        </div>
      )}
      <div className={held ? "bank show-impact" : "bank"} onMouseLeave={() => setPreview("")}>
        {banks.map((group) => (
          <div className="sub-bank" key={group.label} style={{ flexGrow: group.cases.length }}>
            <div className="group-label">{group.label}</div>
            <div className="key-column">
              <span>
                Case <Icon name="arrow" />
              </span>
              {site.versions.map((v) => (
                <span key={v.id}>
                  {v.label.split(",")[0]} <small>{v.prompt}</small>
                </span>
              ))}
            </div>
            {group.cases.map((c) => (
              <button
                className={`bank-column${c.id === here.case ? " picked" : ""}`}
                key={c.id}
                aria-label={`${c.id} · ${group.label}. ${c.prompt} ${c.runs.flat().filter((r) => r.verdict === "fail").length} failed. Pick one of ${c.runs.flat().length} runs.`}
                aria-haspopup="dialog"
                onMouseEnter={() => setPreview(c.id)}
                onFocus={() => setPreview(c.id)}
                onBlur={() => setPreview("")}
                onClick={() => setSelected(c.id)}
              >
                <span>{c.id}</span>
                {c.runs.map((group) => (
                  <span aria-hidden="true" key={group[0].version}>
                    {group.map(lamp)}
                  </span>
                ))}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="read-case">
        <span>
          Choose a case <Icon name="arrow" />
        </span>
        <div>
          <b>{active.id}</b> <q>{active.prompt}</q>
        </div>
        <a href="#/results/cases">
          All results <Icon name="arrow" />
        </a>
      </div>
      {chosen && (
        <Sheet title={`${chosen.id} / ${KIND_LABEL[chosen.kind]}`} onClose={() => setSelected("")}>
          <p className="order-prompt">
            <q>{chosen.prompt}</q>
          </p>
          <p>Pick a recording to replay with your gate rules. Each key shows the gate decision and the original code grade.</p>
          {chosen.runs.map((group, i) => (
            <div key={group[0].version} className="run-group">
              <h3>{site.versions[i].label}</h3>
              <div>
                {group.map((r) => {
                  const f = fates.get(r.id)!;
                  return (
                    <button
                      key={r.id}
                      aria-current={r.id === current || undefined}
                      onClick={() => {
                        setSelected("");
                        setPreview("");
                        onPick(r.id);
                      }}
                    >
                      <span>Run {r.repeat}</span>
                      <strong>
                        {lamp(r)}
                        {labels[f.fate]}
                        {f.interrupts && "*"}
                      </strong>
                      <span>Code {r.verdict}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="muted small">
            * Stops a call that ran in the recording. Approval applies to one replay and leaves the original grade and these counts
            unchanged.
          </p>
        </Sheet>
      )}
    </>
  );
}
