/** The two numbers that matter. They stand still; only their value follows the lever. */
export function Numbers({ items }: { items: { n: number; what: string; how: string; kind: "gift" | "knit" }[] }) {
  return (
    <dl className="numbers">
      {items.map((x) => (
        <div key={x.kind} className={x.kind}>
          <dd key={x.n}>{x.n.toLocaleString("en-US")}</dd>
          <dt>{x.what} <b>{x.how}</b></dt>
        </div>
      ))}
    </dl>
  );
}
