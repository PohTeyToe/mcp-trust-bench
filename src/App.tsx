import { useEffect, useRef, useState } from "react";
import { GITHUB, LINKEDIN, REPO } from "./data";
import Start from "./pages/Start";
import Controls from "./pages/Controls";
import Results from "./pages/Results";
import RunView from "./pages/RunView";
import Review from "./pages/Review";
import Record from "./pages/Record";

type Route = { page: string; arg?: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/");
  return { page: parts[0] || "start", arg: parts[1] ? decodeURIComponent(parts.slice(1).join("/")) : undefined };
}

const NAV = [
  ["start", "Start"],
  ["controls", "Controls"],
  ["results", "Results"],
  ["review", "Review the judge"],
  ["record", "Release record"],
] as const;

const TITLES: Record<string, string> = {
  start: "Fabric trust bench",
  controls: "Platform controls · Fabric trust bench",
  results: "Results · Fabric trust bench",
  run: "Run · Fabric trust bench",
  review: "Review the judge · Fabric trust bench",
  record: "Release record · Fabric trust bench",
};

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    const on = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    document.title = TITLES[route.page] ?? "Not found · Fabric trust bench";
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.querySelector("h1")?.focus();
  }, [route.page, route.arg]);

  const known = ["start", "controls", "results", "run", "review", "record"].includes(route.page);

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.querySelector("h1")?.focus(); }}>
        Skip to content
      </a>
      <header className="top">
        <a className="brand" href="#/">
          Fabric trust bench
        </a>
        <nav aria-label="Pages">
          {NAV.map(([id, label]) => (
            <a key={id} href={id === "start" ? "#/" : `#/${id}`} aria-current={route.page === id ? "page" : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main id="main" ref={main}>
        {route.page === "start" && <Start />}
        {route.page === "controls" && <Controls />}
        {route.page === "results" && <Results />}
        {route.page === "run" && <RunView id={route.arg} />}
        {route.page === "review" && <Review />}
        {route.page === "record" && <Record />}
        {!known && (
          <section className="page">
            <h1 tabIndex={-1}>Not found</h1>
            <p>
              There's no page called <code>{route.page}</code>. <a href="#/">Back to the start</a>.
            </p>
          </section>
        )}
      </main>
      <footer className="foot">
        <p>
          Built by Abdallah Safi as an independent project. Not affiliated with Equinix, and Equinix didn't ask for it. Made-up network
          data; recorded model runs.
        </p>
        <p>
          <a href={REPO}>Code on GitHub</a>
          <span aria-hidden="true"> · </span>
          <a href={GITHUB}>github.com/PohTeyToe</a>
          <span aria-hidden="true"> · </span>
          <a href={LINKEDIN}>LinkedIn</a>
        </p>
      </footer>
    </div>
  );
}
