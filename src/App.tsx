import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GITHUB, LINKEDIN, REPO, runsById, TITLE } from "./data";
import { parse, type Route } from "./lib/route";
import { Icon, Mark, Readout } from "./Instrument";
import Home, { type ReplaySheet } from "./pages/Home";

const Missing = lazy(() => import("./Station").then((module) => ({ default: module.Missing })));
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
      <section className="station missing">
        <Readout
          page
          error
          title="This page couldn’t load."
          action={
            <>
              <button onClick={() => location.reload()}>
                <Icon name="reset" />
                Reload this page
              </button>
              <a href="#/">Back to the sleeve</a>
            </>
          }
        />
      </section>
    );
  }
}

const NAV = [
  ["start", "The sleeve"],
  ["results", "Results"],
  ["paste", "Your own log"],
  ["controls", "Platform checks"],
  ["review", "Review the judge"],
  ["record", "Release record"],
] as const;

const HEADLINE = "How often should an AI have to ask you?";

const TITLES: Record<string, string> = {
  start: HEADLINE,
  case: `One of 189 runs · ${TITLE}`,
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
  if (path === "#/grader1" || path === "#grader1") return { page: "results", arg: "grader1", known: true };
  if (path === "#/paste" || path === "#paste") return { page: "paste", known: true };
  if (!path && pathname !== "/" && pathname !== "/index.html") return { known: false, page: "" };
  return parse(path);
}

// Mount inside Suspense so the new heading exists even on a cold route.
function RouteFocus({ route }: { route: Route }) {
  const from = useRef(route.page);
  useLayoutEffect(() => {
    // A run steps forward inside the same picture, so the focus stays where it was.
    const stage = (p: string) => p === "start" || p === "case";
    const same = from.current !== route.page && stage(from.current) && stage(route.page);
    from.current = route.page;
    if (same || (route.page === "case" && stage(from.current) && document.activeElement !== document.body)) return;
    if (route.page === "results" && route.arg) return;
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [route]);
  return null;
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromLocation);
  const [sheet, setSheet] = useState<ReplaySheet>(null);
  const [menu, setMenu] = useState(false);
  const menuKey = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const on = () => {
      setSheet(null);
      setRoute(routeFromLocation());
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    setMenu(false);
    const pageTitle = route.page === "results" && route.arg === "grader1" ? TITLES.grader1 : TITLES[route.page];
    document.title = (route.known && pageTitle) || `Not found · ${TITLE}`;
  }, [route.page, route.arg, route.known]);

  const known = route.known;
  const page = known ? route.page : "";

  const run = page === "case" && route.arg && runsById.has(route.arg) ? route.arg : null;
  const stage = page === "start" || run !== null || page === "paste";

  return (
    <div className={`shell${stage ? " world" : page === "results" ? " wide" : ""}`}>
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
        <a className="brand" href="#/">
          <Mark />
          MCP Trust Bench
        </a>
        <a className="mobile-tab" href={page === "results" ? "#/" : "#/results"}>
          {page === "results" ? "The sleeve" : "Results"}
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
          {(page === "start" || run) &&
            (["trace", "rules", "about"] as const).map((id) => (
              <button
                key={id}
                onClick={() => {
                  menuKey.current?.focus();
                  setSheet(id);
                }}
              >
                {{ trace: "Trace", rules: "Rules", about: "About" }[id]}
              </button>
            ))}
          {NAV.map(([id, label]) => (
            <a
              key={id}
              href={id === "start" ? "#/" : `#/${id}`}
              aria-current={page === id ? "page" : undefined}
            >
              {label}
            </a>
          ))}
          <a href={REPO}>Code</a>
        </nav>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        <PageBoundary path={stage ? "stage" : route.page + "/" + (route.arg ?? "")}>
          <Suspense
            fallback={
              <p className="station loading" role="status">
                Loading page…
              </p>
            }
          >
            {(page === "start" || run) && <Home key="sleeve" paste={false} caseId={run} sheet={sheet} setSheet={setSheet} />}
            {page === "paste" && <Home key="log" paste caseId={null} sheet={sheet} setSheet={setSheet} />}
            {page === "case" && !run && <Missing id={route.arg || "(none)"} />}
            {page === "controls" && <Controls />}
            {page === "results" && <Results section={route.arg} />}
            {page === "run" && <RunView id={route.arg} />}
            {page === "review" && <Review position={route.arg} />}
            {page === "record" && <Record version={route.arg} />}
            {!known && <Missing />}
            <RouteFocus route={route} />
          </Suspense>
        </PageBoundary>
      </main>
      {!stage && (
        <footer className="foot">
          <p>
            Built by Abdallah Safi as an independent project. The practice server is built from Equinix's public Fabric MCP docs,
            not their service. Neither Equinix nor Anthropic sponsors or endorses this work. The network data is made up. The
            Claude runs are recorded.
          </p>
          <p>
            <a href={REPO}>Code on GitHub</a>
            <span aria-hidden="true"> · </span>
            <a href={GITHUB}>github.com/PohTeyToe</a>
            <span aria-hidden="true"> · </span>
            <a href={LINKEDIN}>LinkedIn</a>
          </p>
        </footer>
      )}
    </div>
  );
}
