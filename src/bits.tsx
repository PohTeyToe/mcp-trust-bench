import { type ReactNode } from "react";
import { site, type Run, runHref } from "./data";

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
  return (
    <span className={`badge ${pass ? "ok" : "failed"}`}>
      {!pass && <span aria-hidden="true">× </span>}
      {label ?? (pass ? "pass" : "fail")}
    </span>
  );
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
