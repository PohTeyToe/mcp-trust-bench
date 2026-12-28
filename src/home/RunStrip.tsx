import { memo, useEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "../Instrument";
import { casesById, runsFor, site, versionLabel, type Run } from "../data";
import type { Fate } from "../lib/replay";

const width = site.cases.length;
const groups = site.versions.map((v) => ({
  name: v.label.split(" ")[0],
  prompt: v.prompt,
  runs: Array.from({ length: site.repeats }, (_, i) => site.cases.map((c) => runsFor(v.id, c.id)[i])).flat(),
}));
const groupSize = width * site.repeats;
const recordings = groups.flatMap((g) => g.runs);
type Fates = Map<string, { fate: Fate; interrupts: boolean }>;

const Lights = memo(function Lights({ runs, fates }: { runs: Run[]; fates: Fates }) {
  return runs.map((r) => {
    const { fate, interrupts } = fates.get(r.id)!;
    return (
      <i
        key={r.id}
        className={`lamp f-${fate}${r.verdict === "fail" ? " failed" : ""}${interrupts && r.pass ? " interrupted" : ""}`}
      />
    );
  });
});

type Drag = {
  id: number;
  x: number;
  y: number;
  bounds: DOMRect[];
  horizontal: boolean;
  last: number;
};

function cellAt(bounds: DOMRect[], x: number, y: number) {
  const group = bounds.findIndex((box, i) => i === bounds.length - 1 || y <= (box.bottom + bounds[i + 1].top) / 2);
  const box = bounds[group];
  const cell = (fraction: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(fraction * n)));
  return group * groupSize + cell((y - box.top) / box.height, site.repeats) * width + cell((x - box.left) / box.width, width);
}

export function RunStrip({
  fates,
  current,
  onPick,
  approved,
}: {
  fates: Fates;
  current: string;
  onPick: (id: string) => void;
  approved: boolean;
}) {
  const index = recordings.findIndex((r) => r.id === current);
  const run = recordings[index];
  const selected = groups[Math.floor(index / groupSize)];
  const prompt = casesById.get(run.case)!.prompt;
  const [scrubbing, setScrubbing] = useState(false);
  const drag = useRef<Drag | null>(null);
  const stop = () => {
    drag.current = null;
    setScrubbing(false);
  };
  useEffect(() => {
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
    };
  }, []);
  const pick = (i: number) => {
    const id = recordings[(i + recordings.length) % recordings.length].id;
    if (current !== id) onPick(id);
  };
  function scrub(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const touch = e.pointerType === "touch";
    // A tap commits on release. Let the browser own vertical gestures before
    // selecting anything, so scrolling across the lights keeps the decision.
    if (touch && !d.horizontal) {
      const dx = Math.abs(e.clientX - d.x),
        dy = Math.abs(e.clientY - d.y);
      if (Math.max(dx, dy) < 8) {
        if (e.type === "pointerup") pick(cellAt(d.bounds, d.x, d.y));
        return;
      }
      if (dy >= dx) return stop();
      d.horizontal = true;
    }
    const i = cellAt(d.bounds, e.clientX, touch ? d.y : e.clientY);
    if (d.last !== i) {
      d.last = i;
      setScrubbing(true);
      pick(i);
    }
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) stop();
  };
  const description = `${versionLabel(run.version)}, run ${run.repeat}. ${prompt} Gate ${fates.get(current)!.fate}. Code ${run.verdict}.`;
  return (
    <section className="archive" id="all-runs" aria-labelledby="all-runs-h" data-scrubbing={scrubbing || undefined}>
      <div className="archive-top">
        <h2 id="all-runs-h">{recordings.length} recordings</h2>
        <span className="selection">
          {scrubbing ? `${selected.name} ${selected.prompt} · Run ${run.repeat}` : `Run ${run.repeat}/${site.repeats}`}
        </span>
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
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || drag.current) return;
          const bounds = Array.from(e.currentTarget.querySelectorAll(".light-group"), (group) => group.getBoundingClientRect());
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, bounds, horizontal: false, last: -1 };
          e.currentTarget.setPointerCapture(e.pointerId);
          if (e.pointerType !== "touch") scrub(e);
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
        {groups.map((group) => (
          <div
            key={group.name + group.prompt}
            className="light-group"
            style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, gridTemplateRows: `repeat(${site.repeats}, 1fr)` }}
          >
            <span className="model-label">
              {group.name} <span>{group.prompt}</span>
            </span>
            <Lights runs={group.runs} fates={fates} />
            {group === selected && (
              <i
                className={`cursor${approved ? " lit" : ""}`}
                style={{ gridColumn: `${(index % width) + 1} / span 1`, gridRow: `${run.repeat} / span 1` }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="lamp-key">
        <span>
          <i className="lamp f-clear" />
          Clear
        </span>
        <span>
          <i className="lamp f-held" />
          Held
        </span>
        <span>
          <i className="lamp f-refused" />
          Refused
        </span>
        <span>
          <i className="lamp failed" />
          Failed grading
        </span>
      </div>
    </section>
  );
}
