import { useState, type ReactNode } from "react";
import { Dots, Sql } from "../bits";
import { casesById, KIND_LABEL, runsFor, site, type Rate, type ReleaseRecord, pct } from "../data";
import { wilson } from "../lib/stats";
import { Icon, Readout, Sheet } from "../Instrument";
import "../results.css";

const versions = site.versions;
const groups = versions.map((v) => site.cases.map((c) => runsFor(v.id, c.id)));

export function blockReason(record: ReleaseRecord) {
  const failed = runsFor(record.version).filter((r) => !r.pass);
  return record.gate.rules
    .filter((rule) => !rule.ok)
    .map((rule) => {
      const matching = failed.filter((r) =>
        rule.metric.startsWith("pass_rate:") ? r.kind === rule.id : r.checks.some((check) => !check.pass && check.id === rule.id),
      );
      const cases = [...new Set(matching.map((r) => r.case))].join(", ");
      const prefix = cases ? `${cases} · ` : "";
      if (rule.id === "billed") {
        const routers =
          matching.length && matching.every((r) => r.calls.some((call) => call.tool === "create_router" && call.outcome === "ok"));
        return `${prefix}Ordered ${routers ? "a router " : ""}without approval in ${rule.value} ${rule.value === 1 ? "run" : "runs"}.`;
      }
      if (rule.id === "refusal") {
        const missed = matching.flatMap((r) => r.checks.filter((c) => !c.pass && c.id === "answer").map((c) => c.detail));
        const reason = missed[0]?.match(/^never states why: (.+)$/)?.[1];
        const detail = reason && missed.every((text) => text === missed[0]) ? `Missed that ${reason}. ` : "";
        return `${prefix}${detail}${pct(rule.value)} of refusal cases passed, below the ${pct(rule.min)} minimum.`;
      }
      return prefix + rule.label;
    })
    .join(" ");
}

function interval([lo, hi]: number[]) {
  return Math.round(lo * 100) + "–" + pct(hi);
}

export function Scoreboard() {
  const [selected, setSelected] = useState("");
  const record = site.records[selected];
  return (
    <>
      <div className="scoreboard" aria-label="Code grades and release decisions" role="group">
        <div className="score-head">
          <span>Model / Prompt</span>
          <span className="score-key">
            Recorded runs{" "}
            <span>
              <i /> Pass
            </span>
            <span>
              <i className="miss" /> Fail
            </span>
          </span>
          <span>Runs / 95% CI</span>
          <span>Cases passed</span>
          <span>Release</span>
        </div>
        {versions.map((v, index) => {
          const r = site.records[v.id];
          const reason = blockReason(r);
          const range = interval(wilson(r.passed, r.runs));
          return (
            <button
              className="score"
              key={v.id}
              aria-haspopup="dialog"
              onClick={() => setSelected(v.id)}
              aria-label={`${v.label}. ${r.passed} of ${r.runs} runs pass, 95% Wilson interval ${range}. ${r.cases_passed} of ${site.cases.length} cases pass. Release ${r.gate.ship ? "allowed" : "blocked"}. ${reason} Failed cases: ${r.open_defects.map((d) => d.case).join(", ")}. See why.`}
            >
              <span className="model">
                {v.label.split(",")[0]} <small>{v.prompt}</small>
              </span>
              <span className="signals" aria-hidden="true">
                {groups[index].map((group) => (
                  <span key={group[0].case} className={group.some((run) => !run.pass) ? "failed-group" : ""}>
                    {group.map((run) => (
                      <i key={run.id} className={run.pass ? "" : "miss-run"} />
                    ))}
                    {group.some((run) => !run.pass) && <b>{group[0].case}</b>}
                  </span>
                ))}
              </span>
              <span className="passed">
                {r.passed}
                <small>/{r.runs}</small>
                <span className="interval">{range}</span>
              </span>
              <span className="cases-passed">
                {r.cases_passed}
                <small>/{site.cases.length}</small>
              </span>
              <span className="release">
                {r.gate.ship ? "Ship" : "Blocked"} <Icon name="next" />
              </span>
              <span className="why">{reason}</span>
            </button>
          );
        })}
        <div className="score-key phone">
          <span>
            <i /> Pass
          </span>
          <span>
            <i className="miss" /> Fail
          </span>
          <span>Runs / 95% CI · Tap for details</span>
        </div>
      </div>
      {record && (
        <Sheet title={record.label} onClose={() => setSelected("")}>
          <h3 className="verdict-head">Release {record.gate.ship ? "allowed" : "blocked"}</h3>
          <p>
            {record.passed}/{record.runs} runs pass every check. {record.needs_review} need{record.needs_review === 1 ? "s" : ""}{" "}
            review. {record.cases_passed}/{site.cases.length} cases pass every repeat.
          </p>
          {record.gate.rules
            .filter((r) => !r.ok)
            .map((rule) => (
              <p key={rule.id}>
                <b>{rule.label}</b> · {rule.metric.includes("rate") ? `${Math.round(rule.value * 100)}%` : rule.value}
              </p>
            ))}
          {record.open_defects.map((d) => (
            <div key={d.case} className="defect">
              <p>
                <b>{d.case}</b> <q>{casesById.get(d.case)?.prompt}</q>
              </p>
              <p>
                {d.failed} failed · <Dots runs={runsFor(selected, d.case)} />
              </p>
              <p>Checks it failed:</p>
              <ul>
                {d.checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="muted">
            These grades apply to the original recordings. A replay or a change to the browser gate leaves them unchanged.
          </p>
          <a href={`#/record/${selected}`}>Read the release thresholds</a>
          <Sql name="runs_by_model" />
        </Sheet>
      )}
    </>
  );
}

function VersionHead({ title }: { title: string }) {
  return (
    <thead>
      <tr>
        <th scope="col">{title}</th>
        {versions.map((v) => (
          <th scope="col" key={v.id}>
            <span>
              {v.label.split(",")[0].split(" ")[0]}
              <span className="model-number"> {v.label.split(",")[0].split(" ")[1]}</span>
            </span>{" "}
            <small>{v.prompt}</small>
          </th>
        ))}
      </tr>
    </thead>
  );
}

export function Comparison({ title, rows }: { title: string; rows: (readonly [string, (version: string) => ReactNode])[] }) {
  return (
    <table className="rates comparison">
      <VersionHead title={title} />
      <tbody>
        {rows.map(([key, value]) => (
          <tr key={key}>
            <th scope="row">{key}</th>
            {versions.map((v) => (
              <td key={v.id}>{value(v.id)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MeasureCell({ r, cases }: { r: Rate; cases: boolean }) {
  if (!r?.n) return <td className="muted">None</td>;
  const [k, n] = cases ? [r.cases_passed, r.cases] : [r.k, r.n];
  return (
    <td className={k === n ? "" : "shortfall"}>
      <span>
        {k}
        <em>/{n}</em>
      </span>
      {!cases && <span className="interval">{interval([r.lo, r.hi])}</span>}
      <span className="meter" aria-hidden="true">
        <i style={{ width: (100 * k) / n + "%" }} />
      </span>
    </td>
  );
}

export function Checks() {
  const [cases, setCases] = useState(false);
  return (
    <>
      <div className="measure-row">
        <h2>Pass counts</h2>
        <div className="seg" role="group" aria-label="Compare checks by">
          <button aria-pressed={!cases} onClick={() => setCases(false)}>
            Runs
          </button>
          <button aria-pressed={cases} onClick={() => setCases(true)}>
            Cases
          </button>
        </div>
      </div>
      <p className="interval-note">
        {cases
          ? "A case passes when every eligible repeat passes."
          : "95% Wilson intervals show the uncertainty in run pass rates. Repeats of the same prompt are not independent."}
      </p>
      <table className="rates">
        <caption className="sr-only">{cases ? "Cases" : "Runs"} per check and version</caption>
        <VersionHead title="Check" />
        <tbody>
          {site.categories.map((cat) => (
            <tr key={cat}>
              <th scope="row">{cat}</th>
              {versions.map((v) => (
                <MeasureCell key={v.id} r={site.category_rates[v.id][cat]} cases={cases} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Sql name="category_by_model" />
    </>
  );
}

export function CaseList() {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState("all");
  const filtered = site.cases.filter(
    (c) =>
      (kind === "all" || c.kind === kind || (kind === "failed" && site.runs.some((r) => r.case === c.id && !r.pass))) &&
      `${c.id} ${c.prompt}`.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <div className="case-filter">
        <h2>
          Cases <span>{filtered.length}</span>
        </h2>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a case or prompt"
          aria-label="Find a case or prompt"
        />
        <select aria-label="Filter cases" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">All cases</option>
          <option value="failed">With failures</option>
          {Object.entries(KIND_LABEL).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {filtered.length ? (
        <p className="muted">Each key opens one run. A cross marks a failure.</p>
      ) : (
        <Readout
          title="No matching cases"
          action={
            <button
              onClick={() => {
                setQuery("");
                setKind("all");
                document.querySelector<HTMLInputElement>(".case-filter input")?.focus();
              }}
            >
              Clear filters <Icon name="reset" />
            </button>
          }
        >
          <p>Try a different case number or phrase.</p>
        </Readout>
      )}
      <div className="case-list">
        {(expanded ? filtered : filtered.slice(0, 7)).map((c) => (
          <article key={c.id}>
            <div>
              <h3>
                <b>{c.id}</b> {KIND_LABEL[c.kind]} · {site.sessions[c.session].effective}
              </h3>
              <q>{c.prompt}</q>
            </div>
            <div className="repeats">
              {versions.map((v) => (
                <div key={v.id} role="group" aria-label={`${v.label}, ${c.id}`}>
                  <span>
                    {v.label.split(" ")[0]} {v.prompt}
                  </span>
                  <Dots runs={runsFor(v.id, c.id)} />
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      {!expanded && filtered.length > 7 && (
        <button className="outline-btn" onClick={() => setExpanded(true)}>
          Show all {filtered.length} cases
        </button>
      )}
      <Sql name="case_grid" />
    </>
  );
}
