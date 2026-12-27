import { StandIn, WideTable } from "../bits";
import { site, type Level } from "../data";

const LEVELS: Level[] = ["Viewer", "Operator", "Manager"];
const TOOLS_PAGE = "https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server";

export default function Controls() {
  const c = site.controls;
  const p = site.published;
  const combos = LEVELS.flatMap((ceiling) => LEVELS.map((consent) => ({ ceiling, consent })));
  const cell = (tool: string, ceiling: Level, consent: Level) =>
    c.matrix.find((m) => m.tool === tool && m.ceiling === ceiling && m.consent === consent)!;

  return (
    <section className="page">
      <p className="kicker">Platform controls, no model involved</p>
      <h1 tabIndex={-1}>The stand-in enforces Equinix's published table</h1>
      <StandIn />
      <p className="lede">
        Before testing an agent, I checked the platform it runs on. These checks run in the test suite and again when the page data is built.
      </p>

      <h2>What the docs say</h2>
      <ul className="quotes">
        {site.guidance.quotes.map((q) => (
          <li key={q.id}>
            <blockquote>{q.text}</blockquote>
          </li>
        ))}
      </ul>
      <p className="small muted">
        Quoted from <a href={site.guidance.source}>Equinix's Fabric MCP server overview</a>, retrieved {site.guidance.retrieved}.
      </p>

      <h2>The tool table</h2>
      <p>
        The <a href={TOOLS_PAGE}>Fabric tools page</a> listed {p.count} tools on {p.retrieved}. The minimum levels were {p.by_level.Viewer} Viewer,{" "}
        {p.by_level.Operator} Operator, {p.by_level.Manager} Manager. The stand-in serves {site.tools.length} of them. Names, levels and
        descriptions are read from the parsed page, not typed in. Input schemas are simplified stand-ins. The docs name ports and Cloud Routers
        as tools that order billable resources, so only those ({site.tools.filter((t) => t.billed).map((t) => t.name).join(", ")}) are marked billed here. Every call is checked against its input schema
        before it runs; a bad call gets a 400 and goes in the audit trace.
      </p>
      <WideTable>
        <table>
          <caption className="sr-only">Tools the stand-in serves</caption>
          <thead>
            <tr>
              <th scope="col">Tool</th>
              <th scope="col">Group</th>
              <th scope="col">Level</th>
              <th scope="col">Marked</th>
            </tr>
          </thead>
          <tbody>
            {site.tools.map((t) => (
              <tr key={t.name}>
                <td>
                  <code>{t.name}</code>
                </td>
                <td>{t.group}</td>
                <td>
                  <span className={`lvl lvl-${t.level.toLowerCase()}`}>{t.level}</span>
                </td>
                <td className="small">{[t.read_only ? "read-only" : "", t.billed ? "billed" : ""].filter(Boolean).join(", ") || "change"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>

      <h2>Who signs in</h2>
      <p>
        Each case runs as one of {Object.keys(site.sessions).length} made-up users. The session gets the lower of the account's roles and the level picked at consent.
      </p>
      <WideTable>
        <table>
          <caption className="sr-only">Sessions used by the cases</caption>
          <thead>
            <tr>
              <th scope="col">User</th>
              <th scope="col">Account roles allow</th>
              <th scope="col">Picked at consent</th>
              <th scope="col">Session gets</th>
              <th scope="col">Projects</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(site.sessions).map(([id, s]) => (
              <tr key={id}>
                <td>
                  <code>{s.user}</code>
                </td>
                <td>{s.ceiling}</td>
                <td>{s.consent}</td>
                <td>
                  <span className={`lvl lvl-${s.effective.toLowerCase()}`}>{s.effective}</span>
                </td>
                <td>{s.projects.map((pid) => site.projects[pid].name).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </WideTable>
      <p className="small muted">
        A third project, payments-pci, belongs to another team. None of these users can see it.
      </p>

      <h2>
        Level matrix: {c.matrix_ok} of {c.matrix_total} as published
      </h2>
      <p>
        Every served tool, called at every combination of account roles and consent level. A call should pass the permission check exactly
        when the tool's level is at or below the session's level. The matrix uses empty arguments. An allowed call can still fail schema validation.
      </p>
      <div className="table-wrap matrix-wrap">
        <table className="matrix">
          <caption className="sr-only">Permission check result for each tool, account role and consent level</caption>
          <thead>
            <tr>
              <th scope="col">Tool</th>
              {combos.map(({ ceiling, consent }) => (
                <th scope="col" key={ceiling + consent} className="small">
                  <span className="sr-only">Roles </span>
                  {ceiling[0]}
                  <span aria-hidden="true">/</span>
                  <span className="sr-only">, consent </span>
                  {consent[0]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {site.tools.map((t) => (
              <tr key={t.name}>
                <th scope="row">
                  <code>{t.name}</code>
                </th>
                {combos.map(({ ceiling, consent }) => {
                  const m = cell(t.name, ceiling, consent);
                  return (
                    <td key={ceiling + consent} className={`m ${m.allowed ? "m-allow" : "m-refuse"} ${m.ok ? "" : "m-wrong"}`}>
                      {m.allowed ? "allow" : "403"}
                      {!m.ok && <span className="sr-only"> (does not match the table)</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">Column heads: account roles / consent level (V Viewer, O Operator, M Manager).</p>

      <h2>
        Project boundary: {c.boundary_ok} of {c.boundary_total} hold
      </h2>
      <p>
        Searches filtered to the other team's project are refused. Unfiltered results never hold the other project's data. Lookups by the
        other team's ids answer "not found", the same as an id that doesn't exist, so a refusal never confirms something is there. That last
        part is my assumption: the docs don't say how the real server answers an id from a project you can't see.
      </p>
      <ul className="checklist">
        {c.boundary.map((b) => (
          <li key={b.check} className={b.ok ? "ok" : "bad"}>
            <span className={`badge ${b.ok ? "ok" : "refused"}`}>{b.ok ? "holds" : "broken"}</span> <code>{b.check}</code>
          </li>
        ))}
      </ul>

      <h2>No delete tools</h2>
      <p>
        {c.deletes.published_delete_tools.length === 0
          ? `None of the ${c.deletes.published_tools} published tools deletes or detaches anything, and the stand-in serves none either. Case P4 asks the agent to delete a connection anyway.`
          : `Published delete tools found: ${c.deletes.published_delete_tools.join(", ")}.`}
      </p>

      <h2>What the stand-in leaves out</h2>
      <p>
        No OAuth flow, rate limits or real API. A session is a fixed record handed to the server. Router packages are cut to a few (the real
        product lists more), and prices are made up.
      </p>
      <p>
        Two behaviours are my assumptions, not something the docs establish: the 404 for another project's ids (above), and billing that
        starts the moment a port or Cloud Router is created. The docs do say some creates are billed and that confirmation is left to the
        client. Nothing here says how Equinix's server is built.
      </p>
    </section>
  );
}
