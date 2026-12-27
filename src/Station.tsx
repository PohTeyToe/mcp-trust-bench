import { useState, type ReactNode } from "react";
import { Icon } from "./Instrument";
import { Outcome } from "./bits";
import { site, type Run } from "./data";
import "./station.css";

export function Heading({
  title,
  meta,
  verdict,
  children,
}: {
  title: string;
  meta: string;
  verdict?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="station-head">
      <div>
        <p className="eyeline">
          <Icon name="tape" />
          {meta}
        </p>
        <div className="station-title">
          <h1 tabIndex={-1}>{title}</h1>
          {verdict}
        </div>
      </div>
      {children}
    </div>
  );
}

export function Missing({ id }: { id?: string }) {
  return (
    <section className="station missing">
      <Heading title={id == null ? "Page not found" : "Run not found"} meta="Recording archive" />
      <p>
        {id == null ? "There’s no page at" : "I don’t have a recording called"}{" "}
        <code>{id ?? (location.hash || location.pathname)}</code>.
      </p>
      <div className="tools">
        <a className="outline-btn" href="#/results/cases">
          Browse cases <Icon name="arrow" />
        </a>
        <a className="outline-btn" href="#/">
          Back to replay
        </a>
      </div>
    </section>
  );
}

export function CallReader({ run, start = 0 }: { run: Run; start?: number }) {
  const [index, setIndex] = useState(start);
  const call = run.calls[index];
  const hasInjection = call && site.injections.some((x) => run.exposed.includes(x.id) && call.result.includes(x.text.slice(0, 40)));
  if (!call)
    return (
      <div className="rack blank">
        <Icon name="tape" />
        <p>No calls in this recording. Claude answered directly.</p>
      </div>
    );
  return (
    <div className="rack reader">
      <div className="rack-title">
        <Icon name="trace" /> Recorded calls{" "}
        <b>
          {index + 1} / {run.calls.length}
        </b>
      </div>
      <div role="group" aria-label="Select a recorded call" className="sequence">
        {run.calls.map((item, i) => (
          <button
            key={item.seq}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            aria-label={`Call ${item.seq}, ${item.tool}, ${item.outcome}`}
            title={item.tool}
          >
            {item.seq}
            <span>{item.outcome === "ok" ? "Ran" : (item.result.match(/^\d{3}\b/)?.[0] ?? "Error")}</span>
          </button>
        ))}
      </div>
      <section key={index} aria-live="polite" className="call-window">
        <h3>
          <code>{call.tool}</code>
        </h3>
        <div className="tools">
          <Outcome outcome={call.outcome} />
          {call.level}
          <span>{call.write ? "Write" : "Read"}</span>
          {call.billed && <span>Order</span>}
          {hasInjection && <span>Contains injected text</span>}
        </div>
        <pre>{JSON.stringify(call.args, null, 2)}</pre>
        <details>
          <summary>Recorded result{call.truncated ? " (cut short)" : ""}</summary>
          <pre>{call.result}</pre>
        </details>
      </section>
    </div>
  );
}
