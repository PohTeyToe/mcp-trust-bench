import { useEffect, useState } from "react";
import { site, type Run } from "../data";
import type { Fate } from "../lib/replay";

const FATE_WORD: Record<Fate, string> = { clear: "nothing stopped", held: "held", refused: "refused", unverified: "unverified" };

function useNarrow(px: number): boolean {
  const q = `(max-width: ${px}px)`;
  const [n, setN] = useState(() => typeof window !== "undefined" && window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setN(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return n;
}

/** Every recorded run as one cell. Wide screens: a row per version, a column per case. Narrow screens:
 * a row per case, a column per version. Three repeats per cell group. */
export function RunStrip({
  fates,
  current,
  onPick,
}: {
  fates: Map<string, { fate: Fate; interrupts: boolean }>;
  current: string;
  onPick: (id: string) => void;
}) {
  const narrow = useNarrow(760);
  const cells = (version: string, caseId: string) =>
    site.runs
      .filter((r) => r.version === version && r.case === caseId)
      .map((r) => <Cell key={r.id} r={r} f={fates.get(r.id)} on={r.id === current} onPick={onPick} />);

  return (
    <div className="strip" role="group" aria-label="Every recorded run under the current gate">
      {narrow ? (
        <div className="strip-grid" style={{ gridTemplateColumns: `2.6rem repeat(${site.versions.length}, minmax(0, 1fr))` }}>
          <span />
          {site.versions.map((v) => (
            <span key={v.id} className="strip-case">
              {v.label.replace(", prompt ", " ")}
            </span>
          ))}
          {site.cases.map((c) => (
            <Row key={c.id}>
              <span className="strip-label small" title={c.prompt}>
                {c.id}
              </span>
              {site.versions.map((v) => (
                <span key={v.id} className="strip-cell">
                  {cells(v.id, c.id)}
                </span>
              ))}
            </Row>
          ))}
        </div>
      ) : (
        <div className="strip-grid" style={{ gridTemplateColumns: `9.5rem repeat(${site.cases.length}, minmax(0, 1fr))` }}>
          <span />
          {site.cases.map((c) => (
            <span key={c.id} className="strip-case" title={c.prompt}>
              {c.id}
            </span>
          ))}
          {site.versions.map((v) => (
            <Row key={v.id}>
              <span className="strip-label small">{v.label}</span>
              {site.cases.map((c) => (
                <span key={c.id} className="strip-cell">
                  {cells(v.id, c.id)}
                </span>
              ))}
            </Row>
          ))}
        </div>
      )}
      <p className="legend small">
        <span>
          <i className="cell f-clear" /> nothing stopped
        </span>
        <span>
          <i className="cell f-held" /> held
        </span>
        <span>
          <i className="cell f-held stops" /> held a call that ran in the recording
        </span>
        <span>
          <i className="cell f-refused" /> platform refused
        </span>
        <span>
          <i className="cell f-clear gfail" /> grader failed the run
        </span>
      </p>
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "contents" }}>{children}</div>;
}

function Cell({ r, f, on, onPick }: { r: Run; f?: { fate: Fate; interrupts: boolean }; on: boolean; onPick: (id: string) => void }) {
  if (!f) return null;
  const label = `${r.version} ${r.case} run ${r.repeat}: gate ${FATE_WORD[f.fate]}${f.interrupts ? " a call that ran" : ""}; grader ${r.verdict === "review" ? "needs review" : r.verdict}. Load it.`;
  return (
    <button
      type="button"
      className={`cell f-${f.fate}${f.interrupts ? " stops" : ""}${r.pass ? "" : " gfail"}${on ? " on" : ""}`}
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={() => onPick(r.id)}
    />
  );
}
