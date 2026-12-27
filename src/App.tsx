import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { GITHUB, LINKEDIN, REPO, TITLE } from "./data";
import { parse, type Route } from "./lib/route";
import { Icon, Mark } from "./Instrument";
import { Missing } from "./Station";
import Home from "./pages/Home";

const GraderHistory = lazy(() => import("./pages/GraderHistory"));
const Controls = lazy(() => import("./pages/Controls"));
const Results = lazy(() => import("./pages/Results"));
const RunView = lazy(() => import("./pages/RunView"));
const Review = lazy(() => import("./pages/Review"));
const Record = lazy(() => import("./pages/Record"));

class PageBoundary extends Component<{ children: ReactNode; path: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: { path: string }) {
    if (this.state.failed && previous.path !== this.props.path) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="station missing" role="alert">
        <h1 tabIndex={-1}>This page couldn’t load.</h1>
        <p>Check your connection and try again.</p>
        <div className="tools">
          <button className="outline-btn" onClick={() => location.reload()}>
            Reload this page
          </button>
          <a href="#/">Back to replay</a>
        </div>
      </section>
    );
  }
}

const NAV = [
  ["start", "Replay"],
  ["results", "Results"],
  ["controls", "Platform checks"],
  ["review", "Review the judge"],
  ["record", "Release record"],
] as const;

const TITLES: Record<string, string> = {
  start: TITLE,
  paste: `Check an MCP log · ${TITLE}`,
  grader1: `Grader history · ${TITLE}`,
  controls: `Platform checks · ${TITLE}`,
  results: `Results · ${TITLE}`,
  run: `Run · ${TITLE}`,
  review: `Review the judge · ${TITLE}`,
  record: `Release record · ${TITLE}`,
};

function routeFromLocation(): Route {
  const { hash, pathname } = window.location;
  const path = hash || (pathname === "/grader1" ? "#/grader1" : "");
  if (path === "#/grader1" || path === "#grader1") return { page: "grader1", known: true };
  if (path === "#/paste" || path === "#paste") return { page: "paste", known: true };
  if (!path && pathname !== "/" && pathname !== "/index.html") return { known: false, page: "" };
  return parse(path);
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromLocation);
  const [menu, setMenu] = useState(false);
  const menuKey = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    const on = () => setRoute(routeFromLocation());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    setMenu(false);
    document.title = (route.known && TITLES[route.page]) || `Not found · ${TITLE}`;
    if (first.current) {
      first.current = false;
      return;
    }
    if (route.page === "results" && route.arg) return; // Results scrolls to the section itself
    window.scrollTo(0, 0);
    // A route may still be loading. Keep keyboard focus in the new main landmark.
    (main.current?.querySelector("h1") ?? main.current)?.focus({ preventScroll: true });
  }, [route.page, route.arg, route.known]);

  const known = route.known;
  const page = known ? route.page : "";

  return (
    <div className={`shell${page === "start" || page === "results" ? " wide" : ""}`}>
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          main.current?.querySelector("h1")?.focus();
        }}
      >
        Skip to content
      </a>
      <header
        className="top"
        onKeyDown={(e) => {
          if (e.key === "Escape" && menu) {
            setMenu(false);
            menuKey.current?.focus();
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
        }}
      >
        <a className="brand" href="#/" onClick={() => setMenu(false)}>
          <Mark />
          MCP Trust Bench
        </a>
        <a className="mobile-tab" href={page === "results" ? "#/" : "#/results"}>
          {page === "results" ? "Replay" : "Results"}
        </a>
        <button
          className="plain nav-key"
          aria-expanded={menu}
          aria-label="Menu"
          aria-controls="site-nav"
          ref={menuKey}
          onClick={() => setMenu(!menu)}
        >
          <Icon name={menu ? "close" : "menu"} />
        </button>
        <nav aria-label="Pages" id="site-nav" className={menu ? "expanded" : ""} onClick={() => setMenu(false)}>
          {NAV.map(([id, label]) => (
            <a key={id} href={id === "start" ? "#/" : `#/${id}`} aria-current={page === id ? "page" : undefined}>
              {label}
            </a>
          ))}
          <a href={REPO}>
            Code <Icon name="external" />
          </a>
        </nav>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        <PageBoundary path={route.page + "/" + (route.arg ?? "")}>
          <Suspense
            fallback={
              <p className="station loading" role="status">
                Loading page…
              </p>
            }
          >
            {(page === "start" || page === "paste") && <Home paste={page === "paste"} />}
            {page === "controls" && <Controls />}
            {page === "results" && <Results section={route.arg} />}
            {page === "grader1" && (
              <section className="page results history-page">
                <div className="result-heading">
                  <h1 tabIndex={-1}>Grader history</h1>
                  <a href="#/results">All results</a>
                </div>
                <p className="eyeline">
                  <Icon name="tape" />
                  Recorded on a stand-in server
                </p>
                <div className="result-detail">
                  <GraderHistory />
                </div>
              </section>
            )}
            {page === "run" && <RunView id={route.arg} />}
            {page === "review" && <Review position={route.arg} />}
            {page === "record" && <Record version={route.arg} />}
            {!known && <Missing />}
          </Suspense>
        </PageBoundary>
      </main>
      <footer className="foot">
        <p>
          Built by Abdallah Safi as an independent project. The stand-in server is built from Equinix's public Fabric MCP docs, not
          their service. Neither Equinix nor Anthropic sponsors or endorses this work. The network data is made up. The Claude runs
          are recorded.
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
