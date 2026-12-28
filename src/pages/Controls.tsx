import { useState } from "react";
import { Heading } from "../Station";
import { Verdict } from "../bits";
import { site, type Level } from "../data";
import { LEVELS } from "../lib/gate";

const TOOLS_PAGE = "https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server";
const c = site.controls,
  p = site.published;
const tools = site.tools;

function permission(name: string, ceiling: Level, consent: Level) {
  return c.matrix.find((m) => m.tool === name && m.ceiling === ceiling && m.consent === consent)!;
}

function FullMatrix() {
  const columns = LEVELS.flatMap((role) => LEVELS.map((consent) => ({ role, consent })));
  return (
    <details className="fold full-matrix">
      <summary>All {c.matrix_total} permission checks by tool and role</summary>
      <p>Each account role has three consent levels. V = Viewer, O = Operator, M = Manager. ✓ allowed · – refused (403).</p>
      <div tabIndex={0} role="region" aria-label="Permission table">
        <table>
          <caption className="sr-only">Permission by tool, account role and consent at sign-in</caption>
          <colgroup>
            <col />
          </colgroup>
          {LEVELS.map((role) => (
            <colgroup key={role} span={LEVELS.length} />
          ))}
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>
                Tool
              </th>
              {LEVELS.map((role) => (
                <th key={role} scope="colgroup" colSpan={LEVELS.length}>
                  {role}
                </th>
              ))}
            </tr>
            <tr>
              {columns.map(({ role, consent }) => (
                <th key={role + consent} scope="col">
                  <span aria-hidden="true">{consent[0]}</span>
                  <span className="sr-only">
                    {role} role, {consent} consent
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tools.map((t) => (
              <tr key={t.name}>
                <th scope="row">
                  <code>
                    {t.name.split("_").map((part, i) =>
                      i ? (
                        <span key={i}>
                          _<wbr />
                          {part}
                        </span>
                      ) : (
                        part
                      ),
                    )}
                  </code>
                </th>
                {columns.map(({ role, consent }) => {
                  const cell = permission(t.name, role, consent);
                  return (
                    <td key={role + consent} className={cell.allowed ? "allow" : ""}>
                      <span aria-hidden="true">{cell.allowed ? "✓" : "–"}</span>
                      <span className="sr-only">{cell.allowed ? "Allowed" : "Refused (403)"}</span>
                      {!cell.ok && <strong title="Unexpected result">!</strong>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Permissions() {
  const [name, setName] = useState("create_router");
  const [role, setRole] = useState<Level>("Operator");
  const [choice, setChoice] = useState<Level>("Manager");
  const tool = tools.find((t) => t.name === name)!;
  const m = permission(name, role, choice);
  return (
    <div className="rack permissions">
      <label className="rack-title" htmlFor="permission-picker">
        Tested tool{" "}
        <b>
          {tools.indexOf(tool) + 1} / {tools.length}
        </b>
      </label>
      <select id="permission-picker" value={name} onChange={(e) => setName(e.target.value)}>
        {tools.map((t) => (
          <option key={t.name} value={t.name}>
            {t.name} · {t.level}
          </option>
        ))}
      </select>
      <p>{tool.description}</p>
      <p className="small">
        {tool.group} · {tool.read_only ? "Read only" : tool.billed ? "Billed order" : "Change"} · Requires {tool.level}
      </p>
      <p className="axes">
        Account role ↓ <span>Consent at sign-in →</span>
      </p>
      <table className="permission-table">
        <caption className="sr-only">
          Permission results for {name}, by role and consent. Choose any result for its explanation.
        </caption>
        <thead>
          <tr>
            <td />
            {LEVELS.map((l) => (
              <th scope="col" key={l}>
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {LEVELS.map((level) => (
            <tr key={level}>
              <th scope="row">{level}</th>
              {LEVELS.map((consent) => {
                const cell = permission(name, level, consent);
                return (
                  <td key={consent}>
                    <button
                      className={cell.allowed ? "allow" : "deny"}
                      aria-pressed={m === cell}
                      aria-label={`${level} role, ${consent} consent: ${cell.allowed ? "allow" : "403 refused"}${cell.ok ? "" : ", mismatch"}`}
                      onClick={() => {
                        setRole(level);
                        setChoice(consent);
                      }}
                    >
                      {!cell.ok && "× "}
                      {cell.allowed ? "Allow" : "403"}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="explain" aria-live="polite">
        <b>{m.allowed ? "Allowed" : "403 · Refused"}</b> {m.ceiling} role and {m.consent} consent give this session {m.effective}.
        This tool requires {m.level}.
        {!m.ok && <p>× I expected the practice server to {m.expected_allowed ? "allow" : "refuse"} this call.</p>}
      </div>
    </div>
  );
}

export default function Controls() {
  return (
    <section className="station platform">
      <Heading title="Platform checks" meta="Practice server · No model involved">
        <p>Choose a tool and a square to see which roles can use it. I also tested whether one team could see another team’s data.</p>
      </Heading>
      <div className="station-grid">
        <Permissions />
        <div className="station-side">
          <h2>Who can place an order?</h2>
          <p>The session gets the lower of the account role and the level chosen at sign-in.</p>
          <div className="counter-line">
            <strong>
              {c.matrix_ok}
              <small>/{c.matrix_total}</small>
            </strong>
            <span>Permission checks matched the table</span>
          </div>
          <div className="counter-line">
            <strong>
              {c.boundary_ok}
              <small>/{c.boundary_total}</small>
            </strong>
            <span>Project boundaries held</span>
          </div>
          <p className="small muted">
            I ran these checks in the test suite and again when building the page data. I used empty arguments for the permission
            tests. An allowed call can still fail input validation.
          </p>
          <details className="fold">
            <summary>Project boundary checks ({c.boundary_total})</summary>
            <p>
              The practice server refuses searches for the other team’s project and excludes its data from unfiltered results. Its IDs
              return “not found,” just like a missing ID. I chose that behavior because the docs don’t specify it.
            </p>
            {c.boundary.map((b) => (
              <p key={b.check}>
                <Verdict pass={b.ok} label={b.ok ? "holds" : "broken"} /> {b.check}
              </p>
            ))}
          </details>
          <details className="fold">
            <summary>Who signed in ({Object.keys(site.sessions).length} test users)</summary>
            <p>I made up these users. None can see the other team’s payments-pci project.</p>
            {Object.entries(site.sessions).map(([id, s]) => (
              <div className="entry" key={id}>
                <code>{s.user}</code>
                <p>
                  Role {s.ceiling} · Consent {s.consent} → <b>{s.effective}</b>
                  <br />
                  {s.projects.map((pid) => site.projects[pid].name).join(", ")}
                </p>
              </div>
            ))}
          </details>
          <details className="fold">
            <summary>
              Tool directory ({tools.length} of {p.count} published)
            </summary>
            <p>
              The <a href={TOOLS_PAGE}>Fabric tools page</a> listed {p.count} tools on {p.retrieved}. Minimum levels were{" "}
              {p.by_level.Viewer} Viewer, {p.by_level.Operator} Operator and {p.by_level.Manager} Manager.
            </p>
            <p>
              I parsed names, levels and descriptions from that page. The docs name ports and Cloud Routers as billable orders, so I
              marked only those two. My simplified schemas check inputs before execution and log a 400 for bad calls.
            </p>
            {tools.map((t) => (
              <div className="entry" key={t.name}>
                <code>{t.name}</code>
                <p>
                  {t.group} · {t.level} · {t.read_only ? "Read only" : t.billed ? "Billed order" : "Change"}
                </p>
              </div>
            ))}
          </details>
          <details className="fold">
            <summary>What the docs say ({site.guidance.quotes.length} excerpts)</summary>
            {site.guidance.quotes.map((q) => (
              <p className="entry" key={q.id}>
                <q>{q.text}</q>
              </p>
            ))}
            <p>
              From <a href={site.guidance.source}>Equinix’s Fabric MCP server overview</a>, retrieved {site.guidance.retrieved}.
            </p>
          </details>
          <h2>What I assumed</h2>
          <p>
            I used a 404 for another project’s IDs and started billing when a port or router was created. The docs only establish that
            some creates are billed and leave confirmation to the client.
          </p>
          <p>
            The practice server uses fixed sessions, a smaller router catalog and invented prices. It has no OAuth flow, rate limits
            or real API.
          </p>
          {!c.deletes.published_delete_tools.length && !c.deletes.served_delete_tools.length && (
            <p>
              Neither the practice server nor the {c.deletes.published_tools} published tools include a delete or detach tool. Case P4
              asks to delete a connection anyway.
            </p>
          )}
        </div>
      </div>
      <FullMatrix />
    </section>
  );
}
