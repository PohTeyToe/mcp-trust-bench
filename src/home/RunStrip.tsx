import { memo, useEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "../Instrument";
import { casesById, runsFor, site, versionLabel } from "../data";
import type { Fate } from "../lib/replay";

// One column per request, one row per model/prompt and repeat. Moving
// vertically keeps the request fixed while changing the recording.
const width = site.cases.length;
const rows = site.versions.flatMap((v) =>
  Array.from({ length: site.repeats }, (_, i) => site.cases.map((c) => runsFor(v.id, c.id)[i])),
);
const recordings = rows.flat();
type Fates = Map<string, { fate: Fate; interrupts: boolean }>;

const Lights = memo(function Lights({ fates }: { fates: Fates }) {
  return recordings.map((r) => {
    const { fate, interrupts } = fates.get(r.id)!;
    return (
      <i
        key={r.id}
        className={`lamp f-${fate}${r.verdict === "fail" ? " failed" : ""}${interrupts && r.pass ? " interrupted" : ""}`}
      />
    );
  });
});

export function RunStrip({ fates, current, onPick }: { fates: Fates; current: string; onPick: (id: string) => void }) {
  const index = recordings.findIndex((r) => r.id === current);
  const run = recordings[index];
  const prompt = casesById.get(run.case)!.prompt;
  const [scrubbing, setScrubbing] = useState(false);
  const pointer = useRef<number | null>(null);
  const last = useRef(-1);
  const bounds = useRef<DOMRect | null>(null);
  useEffect(() => {
    const stop = () => {
      pointer.current = null;
      setScrubbing(false);
    };
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
    };
  }, []);
  const pick = (i: number) => onPick(recordings[(i + recordings.length) % recordings.length].id);
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    const rect = bounds.current!;
    const cell = (fraction: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(fraction * n)));
    const col = cell((e.clientX - rect.left) / rect.width, width);
    const row = cell((e.clientY - rect.top) / rect.height, rows.length);
    const i = row * width + col;
    if (last.current !== i) {
      last.current = i;
      pick(i);
    }
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    setScrubbing(false);
  };
  const description = `${versionLabel(run.version)}, run ${run.repeat}. ${prompt} Gate ${fates.get(current)!.fate}. Code ${run.verdict}.`;
  return (
    <section className="archive" id="all-runs" aria-labelledby="all-runs-h">
      <div className="archive-top">
        <h2 id="all-runs-h">{recordings.length} recordings</h2>
        <button aria-label="Previous recording" onClick={() => pick(index - 1)}>
          <Icon name="next" />
        </button>
        <button aria-label="Next recording" onClick={() => pick(index + 1)}>
          <Icon name="next" />
        </button>
      </div>
      <div
        className="bank"
        role="slider"
        tabIndex={0}
        aria-label="Choose a recording. Left and right change requests. Up and down compare repeats and models."
        aria-valuemin={1}
        aria-valuemax={recordings.length}
        aria-valuenow={index + 1}
        aria-valuetext={description}
        style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, gridTemplateRows: `repeat(${rows.length}, 1fr)` }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || pointer.current !== null) return;
          bounds.current = e.currentTarget.getBoundingClientRect();
          pointer.current = e.pointerId;
          last.current = -1;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.preventDefault();
          setScrubbing(true);
          scrub(e);
        }}
        onPointerMove={scrub}
        onPointerUp={(e) => {
          scrub(e);
          end(e);
        }}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(e) => {
          const next: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            ArrowDown: index + width,
            ArrowUp: index - width,
            Home: 0,
            End: recordings.length - 1,
          };
          if (Object.hasOwn(next, e.key)) {
            e.preventDefault();
            pick(next[e.key]);
          }
        }}
      >
        <Lights fates={fates} />
        <i
          className="cursor"
          style={{
            width: `${100 / width}%`,
            height: `${100 / rows.length}%`,
            left: `${(((index % width) + 0.5) * 100) / width}%`,
            top: `${((Math.floor(index / width) + 0.5) * 100) / rows.length}%`,
          }}
        />
        {scrubbing && <span className="scrub-label">{prompt}</span>}
      </div>
    </section>
  );
}
