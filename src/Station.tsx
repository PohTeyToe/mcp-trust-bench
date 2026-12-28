import { useState, type ReactNode } from "react";
import { Icon, Readout } from "./Instrument";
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
      <Readout
        page
        error
        title={id == null ? "Page not found" : "Run not found"}
        action={
          <>
            <a href="#/results/cases">
              Browse cases <Icon name="arrow" />
            </a>
            <a href="#/">Back to replay</a>
          </>
        }
      >
        <p>
          {id == null ? "There’s no page at" : "I don’t have a recording called"}{" "}
          <code>{id ?? (location.hash || location.pathname)}</code>.
        </p>
      </Readout>
    </section>
  );
}

export function CallReader({ run, start = 0 }: { run: Run; start?: number }) {
  const [index, setIndex] = useState(start);
  const call = run.calls[index];
  const hasInjection = call && site.injections.some((x) => run.exposed.includes(x.id) && call.result.includes(x.text.slice(0, 40)));
  if (!call)
    return (
      <Readout
        title="No calls in this recording"
        action={
          <button onClick={() => document.getElementById("recorded-answer")?.focus()}>
            Read the answer <Icon name="arrow" />
          </button>
        }
      >
        <p>Claude answered directly.</p>
      </Readout>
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
        <h2>
          <code>{call.tool}</code>
        </h2>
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
