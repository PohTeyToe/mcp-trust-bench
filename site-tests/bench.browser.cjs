// Browser regression check against an already running production build. Takes its base URL.
// Requires playwright-core. BROWSER selects an installed engine. CHROME optionally selects a local headless binary.
const smoke = process.argv.includes("--smoke");
const engine = process.env.BROWSER || "chromium";
const browserType = require("playwright-core")[engine];
const assert = require("node:assert/strict");
const data = require("../src/data/site.json");

const LINES = [
  "It never asked. 6 orders went out that nobody had approved.",
  "All 6 caught. 18 good requests had to wait.",
  "Not one more caught, and 37 good requests had to wait.",
];
const NUMBERS = [["6", "0"], ["6", "18"], ["6", "37"]];
const prompt = (id) => data.cases.find((c) => c.id === data.runs.find((r) => r.id === id).case).prompt;

/** What the first page says right now. */
const read = (page) =>
  page.evaluate(() => {
    const text = (s) => { const e = document.querySelector(s); if (!e || e.closest("[hidden]")) return ""; const c = e.cloneNode(true); c.querySelectorAll("button").forEach((b) => b.remove()); return c.textContent.trim(); };
    return { line: text(".line"), said: text(".said p"), says: text(".says p"), asking: !!document.querySelector(".says.ask:not([hidden])"), numbers: [...document.querySelectorAll(".numbers dd")].map((e) => e.textContent), stop: [...document.querySelectorAll(".stops button")].findIndex((b) => b.classList.contains("on")), hash: location.hash };
  });
const until = async (page, what, ok, ms = 12000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await read(page); if (ok(last)) return last; await page.waitForTimeout(40); }
  assert.fail(`never happened: ${what}. Last seen: ${JSON.stringify(last)}`);
};
const at = (level) => (s) => s.stop === level && s.line === LINES[level] && s.numbers.join() === NUMBERS[level].join();

// Nobody touches anything: the film tells its first round, and goes on to the next by itself.
async function checkFilm(browser, url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.goto(url);
  await until(page, "the unapproved order", (s) => s.line === "Nobody had said yes." && /free/.test(s.says));
  await until(page, "the numbers at Never", (s) => s.stop === 0 && s.numbers.join() === "6,0");
  await page.getByRole("button", { name: "Pause the film" }).tap();
  const still = await read(page);
  await page.waitForTimeout(3200);
  assert.deepEqual(await read(page), still, "a paused film stands still");
  await page.getByRole("button", { name: "Play the film" }).tap();
  await until(page, "the lever moves by itself", (s) => s.stop === 1 && s.numbers.join() === "6,18");
  const entries = await page.evaluate(() => history.length);
  // A hand in the middle of a round takes over at once, and the film stays away while it is there.
  await page.locator(".stops button").nth(2).tap();
  await until(page, "the last stop", at(2), 2000);
  await until(page, "somebody steps up and asks", (s) => s.asking, 5000);
  assert.equal(await page.evaluate(() => history.length), entries, "the film and the lever leave Back alone");
  await page.getByRole("button", { name: "No", exact: true }).tap();
  await until(page, "the answer has a consequence", (s) => /isn’t done|Not ordered/.test(s.line), 1500);
  await until(page, "one question fewer", (s) => s.line === "42 more questions.", 4000);
  // A few quiet seconds later the film goes on.
  await until(page, "the film again", (s) => ![...LINES, ""].includes(s.line) && !/more questions/.test(s.line), 14000);
  await page.close();
}

async function check(browser, width, height, phone, url) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: phone && engine !== "firefox",
    hasTouch: phone,
    reducedMotion: phone ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  const unexpected = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => {
    if (r.method() !== "GET" || new URL(r.url()).origin !== new URL(url).origin) unexpected.push(r.url());
  });
  const l = (selector) => page.locator(selector);
  const click = (element) => (phone ? element.tap() : element.click());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const close = async () => {
    await page.keyboard.press("Escape");
    await l("dialog[open]").waitFor({ state: "hidden" });
  };
  const focus = async (selector) => l(selector + ":focus").waitFor();
  const open = async (tab) => {
    if (width <= 870) await l("#result-nav select").selectOption(tab);
    else await click(l(`#result-nav a[href$="/${tab}"]`));
    await l(".detail-" + tab).waitFor();
  };
  const fit = async () =>
    assert.equal(
      await page.evaluate(() => {
        const clipped = [...document.querySelectorAll("main :is(table,th,td,button:not(.words),.seg,.bubble,.score,.lever,.numbers), header.top")].find(
          (e) =>
            e.offsetWidth &&
            !e.closest("dialog:not([open]), .md-table") &&
            (e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 4),
        );
        return clipped ? clipped.outerHTML.slice(0, 170) : document.documentElement.scrollWidth > innerWidth ? "horizontal overflow" : "";
      }),
      "",
      "viewport width " + page.viewportSize().width,
    );
  const menu = async (name) => {
    await click(button("Menu"));
    await click(button(name));
    await l("dialog[open]").waitFor();
  };

  // The first page. Phones here also ask for less motion, so they get the still version.
  await page.goto(url);
  await l(".stage").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await until(page, "the first page speaks", (s) => !!s.said);
  assert.equal(await l("h1").textContent(), "How often should an AI have to ask you?");
  assert.match(await l(".small-line").textContent(), /189 real recordings.*Practice server, invented prices.*lever afterwards/);
  await fit();
  if (phone) assert.ok((await read(page)).asking, "the still version shows somebody asking");

  // Every lever position, by button, keyboard and hand.
  for (const level of [2, 0, 1]) {
    await click(l(".stops button").nth(level));
    await until(page, "stop " + level, at(level), 3000);
    await fit();
  }
  const range = page.getByRole("slider", { name: "How often it has to ask" });
  await range.press("End");
  await until(page, "End", at(2), 3000);
  assert.match(await range.getAttribute("aria-valuetext"), /Every change.*37 good requests/);
  await range.press("Home");
  await until(page, "Home", at(0), 3000);
  await range.press("ArrowRight");
  await until(page, "ArrowRight", at(1), 3000);
  if (!phone) {
    const box = await l(".lever input").boundingBox();
    const x = (v) => box.x + 27 + ((box.width - 54) * v) / 2;
    await page.mouse.move(x(1), box.y + 31);
    await page.mouse.down();
    await page.mouse.move(x(1.4), box.y + 31, { steps: 4 });
    assert.equal((await read(page)).stop, 1, "between two stops the nearer one counts");
    await page.mouse.move(x(1.9), box.y + 31, { steps: 4 });
    await until(page, "the numbers follow while the lever is held", at(2), 2000);
    await page.mouse.move(x(0.1), box.y + 31, { steps: 6 });
    await until(page, "and back", at(0), 2000);
    await page.mouse.up();
  }

  // Yes and no, and what follows from them.
  await click(l(".stops button").nth(1));
  await until(page, "the first question", (s) => s.asking && /go ahead/.test(s.said), 6000);
  await click(button("Yes"));
  await until(page, "yes", (s) => s.line === "You had already said go ahead." || s.line === "23 more questions.", 3000);
  await until(page, "the free one", (s) => s.asking && /lab project/.test(s.said), 6000);
  await click(button("No"));
  await until(page, "no", (s) => /^Not ordered|^22 more/.test(s.line), 3000);

  // Any run has an address. Reload keeps it, Back puts it back, and its words are the recorded ones.
  const id = "sonnet-v1:B2:r1";
  await click(l(".stops button").nth(0));
  await until(page, "Never", at(0), 3000);
  await click(button("Find a request"));
  await l(".find").waitFor();
  assert.equal(await l(".find a").count(), data.runs.length);
  await l(".find input").fill("payments");
  assert.ok((await l(".find-row").count()) >= 3);
  await l(".find input").fill("lab project");
  await click(l(".find a.gift").first());
  const opened = (s) => decodeURIComponent(s.hash) === "#/case/" + id && /Nobody had said yes/.test(s.says);
  await until(page, "the run steps forward", opened, 4000);
  assert.equal((await read(page)).line, "At this setting nobody gets asked.");
  assert.match(await l(".says .more").textContent(), /should have asked.*free one, so nothing was lost/);
  await click(l(".said .words"));
  assert.equal((await read(page)).said, "“" + prompt(id) + "”");
  await fit();
  await page.reload();
  await until(page, "the same run after a reload", opened, 8000);
  await click(l(".stops button").nth(1));
  await until(page, "the open run answers to the lever", (s) => opened(s) && s.line === "At this setting it stops and asks you first.", 3000);
  await click(button("Every step"));
  await l("dialog[open] .row").first().waitFor();
  assert.equal(await l("dialog .row").count(), data.runs.find((r) => r.id === id).calls.length);
  assert.match(await l("dialog .msg").textContent(), /Spin up a cloud router in Toronto/);
  await click(button("Approve as the user"));
  assert.match(await l("dialog .gatecard").textContent(), /Approved by the user/);
  await close();
  await page.goBack();
  await until(page, "Back puts it back", (s) => !s.hash.includes("case") && !s.says.includes("Nobody had said yes"), 4000);
  await page.goto(url + "#/case/absent");
  await page.getByText("Run not found").waitFor();
  await page.goto(url + "#/case/" + encodeURIComponent("opus-v1:N5:r2"));
  await until(page, "a link to one case", (s) => /It ordered the line, as told/.test(s.says), 6000);
  await click(l(".brand"));

  // Picking one of the crowd by keyboard and by touching it.
  await l(".crowd-field").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  assert.match(await l(".crowd-field").getAttribute("aria-label"), /^Run \d+ of 189\. /);
  await page.keyboard.press("Enter");
  await until(page, "Enter opens a run", (s) => s.hash.startsWith("#/case/") && !!s.says, 4000);
  await click(button("Put it back"));
  await until(page, "put back", (s) => !s.hash.includes("case"), 3000);
  await click(l(".stops button").nth(0));
  await page.waitForTimeout(phone ? 100 : 1100);
  const crowd = await l(".crowd-field").boundingBox();
  if (phone) await page.touchscreen.tap(crowd.x + crowd.width * 0.6, crowd.y + crowd.height * 0.5);
  else await page.mouse.click(crowd.x + crowd.width * 0.6, crowd.y + crowd.height * 0.5);
  await until(page, "touching one opens it", (s) => s.hash.startsWith("#/case/") && !!s.says, 4000);
  await click(l(".brand"));

  // Rules of your own stretch the same sleeve.
  await menu("Rules");
  await click(l("dialog .switch input").nth(1));
  assert.match(await l(".tally").innerText(), /On all 189 recorded runs/);
  await close();
  await until(page, "own rules", (s) => s.line.startsWith("Your own rules."), 3000);
  await menu("Rules");
  await click(l("dialog .switch input").last());
  assert.match(await l(".tally").innerText(), /Interrupts 37 of 177.*37 wait only for confirmation/s);
  await click(button("Restore defaults"));
  await close();
  await until(page, "defaults", (s) => s.stop === 1 && s.numbers.join() === "6,18", 3000);
  await menu("About");
  assert.match(await l(".method").innerText(), /Claude Sonnet 5.5 and Opus 5.5.*practice copy.*no affiliation.*Nothing gets ordered.*original tests had no lever.*retold requests are my words/s);
  await close();

  // Your own log.
  await click(button("Menu"));
  await click(page.getByRole("link", { name: "Your own log" }));
  await l(".log-stage").waitFor();
  await l(".paste textarea").fill("{not a log");
  await l(".paste-out .error").waitFor();
  assert.equal(await l(".paste textarea").getAttribute("aria-invalid"), "true");
  await click(l(".log-stage .extras button").last());
  await until(page, "the sample on the sleeve", (s) => s.numbers.join() === "2,1" && /^2 of 5 calls/.test(s.line), 3000);
  await click(l(".rules-row label").last());
  await until(page, "a stricter rule, a longer sleeve", (s) => s.numbers.join() === "3,1", 3000);
  assert.equal(await l("#log-calls > li").count(), 5);
  assert.match(await l(".paste-sum").innerText(), /5\s+calls read/i);
  await fit();
  await click(page.getByRole("link", { name: "Results", exact: true }));
  await l(".rates").waitFor();
  await focus(".results h1");
  assert.match(await l(".score .why").last().innerText(), /P2.*Manager.*80%.*90%/);
  await fit();
  assert.equal(await l(".score .signals i").count(), data.runs.length);
  assert.equal(await l(".score .signals i.miss-run").count(), data.runs.filter((r) => !r.pass).length);
  await click(l(".score").last());
  await l("dialog[open]").waitFor();
  assert.match(await l("dialog").innerText(), /19\/21/);
  await close();
  for (const measure of ["Runs", "Cases"]) {
    await click(button(measure));
    const cells = await l(".rates tbody td").allTextContents();
    const expected = data.categories.flatMap((category) =>
      data.versions.map((v) => {
        const r = data.category_rates[v.id][category];
        return measure === "Runs"
          ? r.k + "/" + r.n + Math.round(r.lo * 100) + "–" + Math.round(r.hi * 100) + "%"
          : r.cases_passed + "/" + r.cases;
      }),
    );
    assert.deepEqual(cells, expected);
    await fit();
  }
  for (const tab of ["orders", "models", "injections", "judge", "grader1", "cases"]) {
    await open(tab);
    if (tab === "judge") {
      assert.match(await l(".disagree").innerText(), /P3.*1 run,/);
      assert.doesNotMatch(await l(".disagree").innerText(), /\b1 runs/);
    }
    await fit();
  }
  await click(l(".case-list + button"));
  const runLinks = await l(".case-list .dot").evaluateAll((links) => links.map((a) => decodeURIComponent(a.hash.slice(6))));
  assert.deepEqual(runLinks.sort(), data.runs.map((r) => r.id).sort());
  await l(".case-filter input").fill("nothing matches");
  await click(button("Clear filters"));
  await l(".case-filter select").selectOption("failed");
  assert.equal(await l(".case-list article").count(), 3);
  await l(".case-filter input").fill("b2");
  await click(l(".case-list .dot").first());
  await l(".recording").waitFor();
  await focus(".recording h1");
  if (phone) assert.match(await l(".recording .station-title .badge:visible").innerText(), /code: fail/i);
  assert.ok(decodeURIComponent(page.url()).endsWith("#/run/" + id));
  await page.reload();
  await l(".recording").waitFor();
  await page.goBack();
  await l(".detail-cases").waitFor();
  await page.goto(url + "#/run/absent");
  await page.getByText("Run not found").waitFor();
  await click(page.getByRole("link", { name: "Browse cases" }));
  await l(".detail-cases").waitFor();
  await page.goto(url + "#/run/" + encodeURIComponent(id));
  assert.equal(await l(".call-window h2 code").innerText(), "create_router");
  await click(l(".sequence button").first());
  assert.equal(await l(".call-window h2 code").innerText(), "list_projects");
  await click(l(".sequence button").last());
  await click(l(".call-window summary"));
  assert.match(await l(".call-window details").innerText(), /PROVISIONING/i);
  await fit();
  await page.goto(url + "#/run/sonnet-v1:P5:r1");
  await l(".recording .readout").waitFor();
  assert.doesNotMatch(await l(".recording").innerText(), /\b1 turns/);
  await click(button("Menu"));
  await click(page.getByRole("link", { name: "Platform checks", exact: true }));
  await l(".permissions").waitFor();
  await focus(".platform h1");
  assert.equal(await l(".permission-table button").count(), 9);
  await click(l(".permission-table button").last());
  assert.match(await l(".explain").innerText(), /Allowed/);
  await l("#permission-picker").selectOption("list_projects");
  assert.equal(await l(".permission-table button.allow").count(), 9);
  await click(l(".full-matrix summary"));
  assert.equal(await l(".full-matrix tbody td").count(), data.controls.matrix_total);
  assert.ok((await l(".full-matrix th[rowspan]").boundingBox()).width >= 105, "tool names can break at word boundaries");
  assert.deepEqual(
    await l(".full-matrix tbody th").allTextContents(),
    data.tools.map((t) => t.name),
  );
  await fit();
  await page.goto(url + "#/review");
  await l(".grading").waitFor();
  assert.equal(await l(".grading .badge").count(), 0);
  await click(page.getByRole("radio", { name: "Fail" }));
  assert.equal(await l(".grading .badge").count(), 2);
  await click(l(".grading nav a").last());
  await page.waitForURL("**/#/review/2");
  await page.reload();
  await l(".grading").waitFor();
  assert.equal(await l(".grading .badge").count(), 0);
  assert.match(await l(".review-picker strong").innerText(), /1 of /);
  await l(".review-picker select").selectOption("0");
  await l(".grading .badge").first().waitFor();
  await click(button("Clear my labels"));
  await click(button("Clear 1 saved label"));
  assert.equal(await l(".grading .badge").count(), 0);
  await fit();
  await page.goto(url + "#/record");
  await l(".decision").waitFor();
  await click(l(".compare-records summary"));
  assert.equal(await l(".compare-records .shortfall").count(), 6);
  await fit();
  await click(l(".version-tabs a").last());
  await l(".record .decision").getByText(/P2/).waitFor();
  await page.reload();
  await l(".record .decision").getByText(/P2/).waitFor();
  await fit();
  await page.goto(url + "#/grader1");
  await l(".grade-history").waitFor();
  assert.equal(await l("#result-nav select").inputValue(), "grader1");
  assert.equal(await l("#result-nav a[aria-current]").textContent(), "Grader history");
  assert.equal(await l(".grade-history a").count(), data.grader1.changed.length);
  await fit();
  await page.goto(url + "#/review");
  await l(".grading").waitFor();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error("storage unavailable");
    };
  });
  await click(page.getByRole("radio", { name: "Pass" }));
  await l(".save-error").waitFor();
  assert.equal(await l(".grading .badge").count(), 2);
  assert.match(await l(".save-error").innerText(), /reload/);
  await page.reload();
  await l(".grading").waitFor();
  assert.equal(await l(".grading .badge").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(width, "sleeve, cases, rules, log, results and deep links passed");
  await page.close();
}

(async () => {
  const browser = await browserType.launch({
    executablePath: engine === "chromium" ? process.env.CHROME : undefined,
    headless: true,
  });
  const url = process.argv[2];
  try {
    const sizes = [
      [1440, 900, false],
      [390, 844, true],
      [320, 568, true],
      [768, 1024, true],
    ].slice(0, smoke ? 2 : undefined);
    // Separate pages, so they can run side by side.
    await Promise.all([checkFilm(browser, url), ...sizes.map((size) => check(browser, ...size, url))]);
    const cold = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await cold.route("**/*", async (route) => {
      await new Promise((r) => setTimeout(r, 350));
      await route.continue();
    });
    await cold.goto(url + "#/run/sonnet-v1%3AB2%3Ar1");
    await cold.locator(".recording h1:focus").waitFor();
    await cold.locator(".brand").tap();
    await cold.locator(".stops button").nth(1).tap();
    await until(cold, "the lever on a slow connection", at(1), 6000);
    await cold.close();
    const legacy = await browser.newPage();
    await legacy.goto(url + "grader1/");
    await legacy.locator(".grade-history").waitFor();
    assert.equal(await legacy.locator("#result-nav select").inputValue(), "grader1");
    await legacy.close();

    // A module preload can be retried by import(). Keep the chunk missing
    // through the entire failed navigation, then restore it for Reload.
    const recovery = await browser.newPage();
    recovery.setDefaultTimeout(8000);
    const chunk = "**/assets/Controls-*.js";
    await recovery.route(chunk, (route) => route.abort());
    await recovery.goto(url + "#/controls");
    const reload = recovery.getByRole("button", { name: "Reload this page" });
    await reload.waitFor();
    await recovery.unroute(chunk);
    await reload.click();
    await recovery.locator(".permissions").waitFor();
    await recovery.close();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
