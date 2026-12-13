import { Fragment, type ReactNode } from "react";
import { parse, type Block, type Inline } from "./lib/markdown";

function one(x: Inline, i: number): ReactNode {
  if (x.t === "text") return <Fragment key={i}>{x.v}</Fragment>;
  if (x.t === "code") return <code key={i}>{x.v}</code>;
  if (x.t === "strong") return <strong key={i}>{inl(x.c)}</strong>;
  return <em key={i}>{inl(x.c)}</em>;
}

function inl(xs: Inline[]): ReactNode {
  return xs.map(one);
}

function block(b: Block, i: number): ReactNode {
  if (b.type === "p") {
    return (
      <p key={i}>
        {b.lines.map((l, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inl(l)}
          </Fragment>
        ))}
      </p>
    );
  }
  if (b.type === "h") return <p key={i} className="md-h">{inl(b.inl)}</p>;
  if (b.type === "list") {
    const items = b.items.map((it, j) => (
      <li key={j}>
        {inl(it.inl)}
        {it.sub && block(it.sub, 0)}
      </li>
    ));
    return b.ordered ? <ol key={i} start={b.start}>{items}</ol> : <ul key={i}>{items}</ul>;
  }
  return (
    <div className="md-table" key={i}>
      <table>
        <thead>
          <tr>{b.head.map((c, j) => <th key={j} scope="col">{inl(c)}</th>)}</tr>
        </thead>
        <tbody>
          {b.rows.map((r, j) => (
            <tr key={j}>{r.map((c, k) => <td key={k}>{inl(c)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A recorded answer, rendered from its markdown. The text is exactly as recorded.
export default function Markdown({ text }: { text: string | null }) {
  if (!text) return <div className="answer md"><p className="muted">No answer.</p></div>;
  return <div className="answer md">{parse(text).map(block)}</div>;
}
