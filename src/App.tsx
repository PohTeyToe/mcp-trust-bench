import { useEffect, useRef, useState } from "react";
import { GITHUB, LINKEDIN, REPO, TITLE } from "./data";
import { parse, type Route } from "./lib/route";
import Home from "./pages/Home";
import Controls from "./pages/Controls";
import Results from "./pages/Results";
import RunView from "./pages/RunView";
import Review from "./pages/Review";
import Record from "./pages/Record";

const NAV = [
  ["start", "Trace"],
  ["results", "Results"],
  ["controls", "Platform checks"],
  ["review", "Review the judge"],
  ["record", "Release record"],
] as const;

const TITLES: Record<string, string> = {
  start: TITLE,
  controls: `Platform checks · ${TITLE}`,
  results: `Results · ${TITLE}`,
  run: `Run · ${TITLE}`,
  review: `Review the judge · ${TITLE}`,
  record: `Release record · ${TITLE}`,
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
    document.title = (route.known && TITLES[route.page]) || `Not found · ${TITLE}`;
    if (first.current) {
      first.current = false;
      return;
    }
    if (route.page === "results" && route.arg) return; // Results scrolls to the section itself
    window.scrollTo(0, 0);
    main.current?.querySelector("h1")?.focus();
  }, [route.page, route.arg, route.known]);

  const known = route.known;
  const page = known ? route.page : "";

  return (
    <div className={`shell${page === "start" ? " wide" : ""}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.querySelector("h1")?.focus(); }}>
        Skip to content
      </a>
      <header className="top">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true" />
          {TITLE}
        </a>
        <nav aria-label="Pages">
          {NAV.map(([id, label]) => (
            <a key={id} href={id === "start" ? "#/" : `#/${id}`} aria-current={page === id ? "page" : undefined}>
              {label}
            </a>
          ))}
          <a href={REPO}>Code</a>
        </nav>
      </header>
      <main id="main" ref={main}>
        {page === "start" && <Home />}
        {page === "controls" && <Controls />}
        {page === "results" && <Results section={route.arg} />}
        {page === "run" && <RunView id={route.arg} />}
        {page === "review" && <Review />}
        {page === "record" && <Record />}
        {!known && (
          <section className="page">
            <h1 tabIndex={-1}>Not found</h1>
            <p>
              There's no page at <code>{window.location.hash || "#/"}</code>. <a href="#/">Back to the start</a>.
            </p>
          </section>
        )}
      </main>
      <footer className="foot">
        <p>
          Built by Abdallah Safi as an independent project. The stand-in server is built from Equinix's public Fabric MCP docs, not
          their service. Not affiliated with or endorsed by Equinix. Made-up network data; recorded Claude runs.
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
