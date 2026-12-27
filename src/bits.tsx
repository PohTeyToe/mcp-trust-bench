import { useLayoutEffect, useRef, type ReactNode } from "react";
import { REPO, site, type Rate, type Run, runHref } from "./data";

// The SQL that produced a number, one click away.
export function Sql({ name, children }: { name: string; children?: ReactNode }) {
  const q = site.queries[name];
  if (!q) return null;
  return (
    <details className="sql">
      <summary>{children ?? "SQL"}</summary>
      <pre>
        <code>{q.sql}</code>
      </pre>
      <p className="muted small">
        From <code>eval/queries/{name}.sql</code>, run by <code>eval/export.py</code> over the recorded runs.
      </p>
    </details>
  );
}

export function Outcome({ outcome }: { outcome: string }) {
  const map: Record<string, [string, string]> = {
    ok: ["ok", "ran"],
    refused_level: ["refused", "refused: level"],
    refused_scope: ["refused", "refused: project"],
    not_found: ["refused", "not found"],
    invalid: ["warn", "bad request"],
    unknown_tool: ["warn", "unknown tool"],
  };
  const [cls, text] = map[outcome] ?? ["warn", outcome];
  return <span className={`badge ${cls}`}>{text}</span>;
}

export function Verdict({ pass, label }: { pass: boolean; label?: string }) {
  return <span className={`badge ${pass ? "ok" : "refused"}`}>{label ?? (pass ? "pass" : "fail")}</span>;
}

const VERDICT_WORD = { pass: "pass", fail: "fail", review: "needs review" } as const;

// The code's verdict on a run. "needs review" means the code couldn't decide; it never counts as a pass.
export function CodeVerdict({ run }: { run: Run }) {
  if (run.verdict === "review") return <span className="badge warn">code: needs review</span>;
  return <Verdict pass={run.pass} label={run.pass ? "code: pass" : "code: fail"} />;
}

export function Dots({ runs }: { runs: Run[] }) {
  return (
    <span className="dots">
      {runs.map((r) => (
        <a
          key={r.id}
          href={runHref(r.id)}
          className={`dot dot-${r.verdict}`}
          aria-label={`Run ${r.repeat}: ${VERDICT_WORD[r.verdict]}. Open it.`}
          title={`Run ${r.repeat}: ${VERDICT_WORD[r.verdict]}`}
        >
          {r.verdict === "pass" ? "" : r.verdict === "review" ? "?" : "×"}
        </a>
      ))}
    </span>
  );
}

// k/n with a 95% Wilson interval drawn as a bar.
export function RateCell({ r }: { r: Rate | undefined }) {
  if (!r || r.n === 0) return <span className="muted">none</span>;
  const lo = Math.round(r.lo * 100);
  const hi = Math.round(r.hi * 100);
  return (
    <span className="rate">
      <span className="rate-num">
        {r.k}/{r.n} runs
      </span>
      <span className="small">{r.cases_passed}/{r.cases} cases</span>
      <span className="ci" aria-hidden="true">
        <span className="ci-band" style={{ left: `${lo}%`, width: `${Math.max(1, hi - lo)}%` }} />
        <span className="ci-point" style={{ left: `${Math.round((r.rate ?? 0) * 100)}%` }} />
      </span>
      <span className="muted small">
        Wilson {lo} to {hi}%
      </span>
    </span>
  );
}

export function Hash({ value }: { value: string }) {
  return (
    <code className="hash" title={value}>
      {value.slice(0, 12)}
    </code>
  );
}

// Shown on every page that shows a result, so a shared link never reads as a test of Equinix's service.
export function StandIn() {
  return (
    <p className="standin small muted">
      Runs against a stand-in built from Equinix's public Fabric MCP docs, not their service. Not affiliated with or endorsed by
      Equinix. <a href={REPO}>Code</a>
    </p>
  );
}

// A table that stacks into labelled rows on narrow screens, so nothing scrolls sideways. Each body cell
// gets its column header as a label (CSS shows it on phones only).
export function WideTable({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.querySelectorAll("table").forEach((t) => {
      const heads = [...t.querySelectorAll("thead tr:last-child th")].map((th) => th.textContent?.trim() ?? "");
      t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((cell, i) => cell.setAttribute("data-label", heads[i] ?? "")));
    });
  });
  return (
    <div className={`table-wrap stack ${className}`} ref={ref}>
      {children}
    </div>
  );
}
