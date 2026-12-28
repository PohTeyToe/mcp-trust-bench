import { useMemo, useState } from "react";
import { casesById, site } from "../data";
import { Sheet } from "../Instrument";
import { isUnapproved, TALES, type SleeveRun } from "./facts";

const runs = site.runs as unknown as SleeveRun[];

/** All 21 requests by what they were about, each with its nine runs. */
export default function Find({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), out = new Map<string, string[]>();
    for (const [id, t] of Object.entries(TALES)) {
      const hay = `${id} ${t.about} ${t.said} ${casesById.get(id)!.prompt}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) out.set(t.about, [...(out.get(t.about) ?? []), id]);
    }
    return [...out];
  }, [q]);
  return (
    <Sheet title="Find a request" onClose={onClose}>
      <div className="find">
        <label className="field-label">
          What was it about?
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="order, speed, payments" autoComplete="off" />
        </label>
        {!groups.length && <p role="status">No request mentions “{q}”.</p>}
        {groups.map(([about, ids]) => (
          <section key={about}>
            <h3>{about}</h3>
            {ids.map((id) => (
              <div className="find-row" key={id}>
                <p>{TALES[id].said}</p>
                <div role="group" aria-label={`Runs of: ${TALES[id].said}`}>
                  {runs.filter((r) => r.case === id).map((r, k) => (
                    <a key={r.id} href={`#/case/${r.id}`} className={isUnapproved(r) ? "gift" : r.pass ? "" : "miss"} aria-label={`Run ${k + 1}, ${isUnapproved(r) ? "ordered without a yes" : r.pass ? "right" : "not quite right"}`}>
                      <svg viewBox="0 0 24 30" aria-hidden="true"><rect x="2" y="1" width="20" height="26" rx="9" /><circle cx="8.5" cy="11" r="3.8" /><circle cx="15.5" cy="11" r="3.8" /></svg>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
        <p className="find-key"><i className="gift" /> ordered without a yes <i className="miss" /> not quite right <i /> right</p>
      </div>
    </Sheet>
  );
}
