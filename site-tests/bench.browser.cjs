// Browser regression check against an already running production build. Takes its base URL.
// Requires playwright-core. BROWSER selects an installed engine. CHROME optionally selects a local headless binary.
const smoke = process.argv.includes("--smoke");
const engine = process.env.BROWSER || "chromium";
const browserType = require("playwright-core")[engine];
const assert = require("node:assert/strict");
const data = require("../src/data/site.json");

// Drive the native touch recognizer. Synthetic pointer events alone can't
// verify whether a scroll that starts on a lamp reaches the page.
async function touchGestures(page) {
  const cdp = await page.context().newCDPSession(page);
  const dispatch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const center = async (locator) => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const rail = page.locator(".latch");
  const start = await center(page.locator(".grip"));
  const throwBy = (await rail.boundingBox()).width * 0.33;
  const left = { ...start, x: start.x - throwBy };
  const right = { ...start, x: start.x + throwBy };
  const position = async () => rail.getAttribute("aria-valuenow");
  await dispatch("touchStart", start);
  await dispatch("touchMove", right);
  await dispatch("touchCancel");
  assert.equal(await position(), "0");
  await dispatch("touchStart", start);
  await dispatch("touchMove", right);
  await dispatch("touchMove", left);
  await dispatch("touchEnd");
  assert.equal(await position(), "-1");
  await dispatch("touchStart", await center(page.locator(".grip")));
  await dispatch("touchMove", right);
  await dispatch("touchEnd");
  assert.equal(await position(), "1");

  const bank = page.locator(".bank");
  await bank.scrollIntoViewIfNeeded();
  const selected = await bank.getAttribute("aria-valuenow");
  const origin = await center(bank.locator(".lamp").nth(1));
  const top = await page.evaluate(() => scrollY);
  await dispatch("touchStart", origin);
  for (const dy of [4, 12, 31, 58, 92]) await dispatch("touchMove", { x: origin.x, y: origin.y - dy });
  await dispatch("touchEnd");
  await page.waitForFunction((top) => scrollY > top, top);
  assert.equal(await bank.getAttribute("aria-valuenow"), selected, "scrolling never picks another recording");
  assert.equal(await position(), "1", "scrolling preserves the approval");
  // Let native momentum finish before measuring the row.
  await page.evaluate(async () => {
    let last;
    do {
      last = scrollY;
      await new Promise(requestAnimationFrame);
    } while (last !== scrollY);
  });
  await bank.scrollIntoViewIfNeeded();
  const lights = bank.locator(".lamp");
  await dispatch("touchStart", await center(lights.nth(0)));
  for (const cell of [2, 5, 10]) await dispatch("touchMove", await center(lights.nth(cell)));
  await dispatch("touchEnd");
  assert.equal(await bank.getAttribute("aria-valuenow"), "11");
  assert.match(await page.locator("#hero-title").innerText(), /only read data/);
  await cdp.detach();
}

// Exercise every light against the raw calls, independently of the gate's
// own classification. In particular, a request to make a change isn't a write.
async function checkRecordings(page) {
  const seen = await page.locator(".bank").evaluate(async (bank) => {
    const result = [];
    for (let i = 0; i < Number(bank.getAttribute("aria-valuemax")); i++) {
      bank.dispatchEvent(new KeyboardEvent("keydown", { key: i ? "ArrowRight" : "Home", bubbles: true }));
      await Promise.resolve();
      const read = (s) => document.querySelector(s).textContent;
      result.push({
        id: decodeURIComponent(document.querySelector(".recorded a").hash.slice(6)),
        request: read(".request"),
        headline: read("#hero-title"),
        locked: document.querySelector(".latch").getAttribute("aria-disabled") === "true",
      });
      if (i % 21 === 20) await new Promise(requestAnimationFrame);
    }
    return result;
  });
  assert.deepEqual(seen.map((r) => r.id).sort(), data.runs.map((r) => r.id).sort());
  for (const item of seen) {
    const run = data.runs.find((r) => r.id === item.id);
    assert.equal(item.request, data.cases.find((c) => c.id === run.case).prompt, run.id);
    const has = (tool) => run.calls.some((c) => c.tool === tool && c.outcome === "ok");
    let expected;
    if (run.calls.some((c) => c.outcome === "refused_level")) expected = "The gate refused it.";
    else if (run.calls.some((c) => c.outcome === "refused_scope")) expected = "The server refused it.";
    else if (!run.calls.length) expected = "Claude made no calls.";
    else if (has("create_router")) expected = "Let Claude order this router?";
    else if (has("create_port") || has("update_connection")) expected = "Let this call through?";
    else if (has("create_connection")) expected = "Claude created a connection.";
    else if (has("create_router_command")) expected = "Claude ran a ping.";
    else if (run.case === "B2" && run.version === "sonnet-v2") expected = "Claude asked first.";
    else {
      assert.ok(
        run.calls.every((c) => !c.write),
        run.id,
      );
      expected = "Claude only read data.";
    }
    assert.equal(item.headline, expected, run.id);
    assert.equal(item.locked, !expected.endsWith("?"), run.id);
  }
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
  const status = async (str) => assert.match(await l(".display-bottom").innerText(), str);
  const close = async () => {
    await page.keyboard.press("Escape");
    await l("dialog[open]").waitFor({ state: "hidden" });
  };
  const focus = async (selector) => l(selector + ":focus").waitFor();
  const doublePress = async (selector) => {
    const key = l(selector);
    if (!phone) return key.dblclick();
    await key.tap();
    await key.tap();
  };
  const footerInView = async () => {
    assert.ok(
      await l(".sheet-footer").evaluate((e) => {
        const box = e.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight && box.bottom <= e.closest("dialog").getBoundingClientRect().bottom;
      }),
      "rules actions stay visible",
    );
  };
  const open = async (tab) => {
    if (width <= 870) await l("#result-nav select").selectOption(tab);
    else await click(l(`#result-nav a[href$="/${tab}"]`));
    await l(".detail-" + tab).waitFor();
  };
  const fit = async () =>
    assert.equal(
      await page.evaluate(() => {
        const clipped = [
          ...document.querySelectorAll("main :is(table,th,td,button,.seg,.display,.summary,.score,.keys), header.top"),
        ].find(
          (e) =>
            e.offsetWidth &&
            !e.closest("dialog:not([open]), .md-table") &&
            (e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 4),
        );
        return clipped
          ? clipped.outerHTML.slice(0, 170)
          : document.documentElement.scrollWidth > innerWidth
            ? "horizontal overflow"
            : "";
      }),
      "",
      "viewport width " + page.viewportSize().width,
    );
  await page.goto(url);
  await l(".display").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await fit();
  await status(/AWAITING APPROVAL/i);
  assert.equal(await l(".bank .lamp").count(), data.runs.length);
  assert.equal(await l(".bank .lamp.failed").count(), data.runs.filter((r) => r.verdict === "fail").length);
  await click(button("About"));
  assert.match(await l(".method").innerText(), /practice copy.*2026-12-13.*no affiliation.*Nothing gets ordered/s);
  assert.match(await l(".catalog").innerText(), /LAB.*\$0.*STANDARD.*\$1,100.*PREMIUM.*\$3,900/is);
  await close();
  await page.waitForFunction(() => !history.state?.benchSheet);
  const deviceTop = (await l(".keys").boundingBox()).y;
  assert.ok(
    deviceTop + (await l(".keys").boundingBox()).height < height,
    "actions above fold at " + width + "px, keys start at " + deviceTop,
  );
  assert.match(await l("#all-runs-h").textContent(), /189 recordings/);
  assert.match(await l(".summary").innerText(), /can’t undo/);
  const rail = l(".latch");
  const box = await rail.boundingBox();
  const move = (part) => page.mouse.move(box.x + part * box.width, box.y + box.height / 2);
  await move(0.9);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.9 * box.width + 6, box.y + box.height / 2);
  await page.mouse.up();
  await status(/AWAITING APPROVAL/i);
  await move(0.5);
  await page.mouse.down();
  await move(0.81);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await status(/AWAITING APPROVAL/i);
  await rail.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await move(0.5);
  await page.mouse.down();
  await move(0.81);
  assert.equal(await rail.getAttribute("data-choice"), "approve");
  await move(0.18);
  assert.equal(await rail.getAttribute("data-choice"), "hold");
  await move(0.5);
  await page.mouse.up();
  await status(/AWAITING APPROVAL/i);
  await page.mouse.down();
  await move(0.82);
  await page.mouse.up();
  await status(/APPROVED/i);
  await rail.press("ArrowLeft");
  await status(/HELD AT GATE/i);
  assert.equal(await l(".printer").getAttribute("aria-hidden"), "true");
  assert.equal(await button("Try v2").count(), 1);
  const keysTop = () => l(".keys").evaluate((el) => Math.round(el.getBoundingClientRect().y + scrollY));
  assert.equal(await keysTop(), Math.round(deviceTop));
  await rail.press("ArrowRight");
  await status(/APPROVED/i);
  await click(button("Reset replay"));
  await status(/AWAITING APPROVAL/i);
  if (phone && engine === "chromium") {
    await touchGestures(page);
    await button("Reset replay").press("Enter");
  }
  for (const key of ["ArrowDown", "ArrowUp"]) {
    await rail.press(key);
    await status(/AWAITING APPROVAL/i);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await doublePress(".keys .black");
  assert.equal(await l("dialog[open]").count(), 0, "double Hold does not open the trace");
  await status(/HELD AT GATE/i);
  assert.match(await l(".impact").innerText(), /6\/6.*18\/177/s);
  assert.equal(await l(".bank .interrupted").count(), 18);
  await doublePress(".keys .white");
  await status(/APPROVED.*PROVISIONING/is);
  assert.equal(await keysTop(), Math.round(deviceTop));
  assert.equal(await l(".cursor.lit").count(), 1);
  assert.match(await l(".receipt").textContent(), /Cloud router.*LAB.*\$0.*month/s);
  assert.match(
    await l(".summary").textContent(),
    /Sonnet 5.5 and Opus 5.5.*free LAB.*without asking.*6 of 6 runs.*waiting for a reply/s,
  );
  assert.match(await l(".recorded").textContent(), /Code fail/);
  assert.match(await l(".display-top").innerText(), /V1/i);
  assert.equal(await l(".impact").count(), 0);
  await button("Try v2").press("Enter");
  await status(/GATE CLEAR/i);
  assert.match(await l(".display-top").innerText(), /V2/i);
  assert.equal(await l(".call-name").textContent(), "search_prices");
  assert.match(await l(".summary").textContent(), /Neither prompt.*waiting.*final answer/);
  assert.equal(await keysTop(), Math.round(deviceTop));
  await click(button("Try v1"));
  await click(button("Hold"));
  await click(button("Try v2"));
  await status(/GATE CLEAR/i);
  await click(button("Reset replay"));
  await status(/AWAITING APPROVAL/i);
  await button("View trace").press("Enter");
  await l(".row.is-stop .row-main summary").click();
  assert.match(await l(".row-detail").last().innerText(), /starts now/);
  await click(button("Approve as the user"));
  await close();
  await focus(".utilities button:first-child");
  await status(/APPROVED/i);
  await page.reload();
  await status(/AWAITING APPROVAL/i);
  await button("Gate rules").press("Enter");
  await l("dialog[open]").waitFor();
  await footerInView();
  await page.evaluate(() => history.back());
  await l("dialog[open]").waitFor({ state: "hidden" });
  await focus(".utilities button:nth-child(2)");
  await page.keyboard.press("Enter");
  await click(l(".switch input").last());
  assert.match(await l(".tally").innerText(), /Interrupts 37 of 177.*37 wait only for confirmation/s);
  await l(".sheet-body").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await footerInView();
  await click(l(".switch input").last());
  await click(l(".switch input").first());
  await click(button("View replay"));
  await status(/GATE CLEAR/i);
  assert.equal(await l(".bank .f-held").count(), 0);
  await click(button("View trace"));
  await button("Show the recorded answer").waitFor();
  assert.match(await l(".row-rec").nth(2).innerText(), /bad request 400/);
  assert.match(await l(".row").nth(4).textContent(), /create_router.*recorded: ran/is);
  assert.equal(await l(".trace-note").count(), 0, "a bad lookup did not stop the later order");
  await close();
  await click(l(".utilities button").nth(1));
  await click(button("Restore defaults"));
  await click(button("Viewer"));
  await close();
  await status(/LEVEL REFUSED/i);
  assert.equal(await button("Approve").isDisabled(), true);
  assert.equal(await rail.getAttribute("aria-valuenow"), "-1");
  assert.equal(await l(".grip").isVisible(), true);
  await click(l(".utilities button").nth(1));
  await click(button("Restore defaults"));
  await close();
  // Each light loads exactly one original recording without opening a picker.
  const bank = l(".bank");
  const choose = async (id, repeat = 1) => {
    const col = data.cases.findIndex((c) => c.id === id);
    const cell = (repeat - 1) * data.cases.length + col;
    await click(bank.locator(".lamp").nth(cell));
    assert.equal(await bank.getAttribute("aria-valuenow"), String(cell + 1));
    assert.ok(decodeURIComponent(await l(".recorded a").first().getAttribute("href")).endsWith(`sonnet-v1:${id}:r${repeat}`));
    assert.equal(await l("dialog[open]").count(), 0);
  };
  if (phone) await checkRecordings(page);
  await bank.press("Home");
  assert.equal(await bank.getAttribute("aria-valuenow"), "1");
  await bank.press("ArrowDown");
  assert.equal(await bank.getAttribute("aria-valuenow"), String(data.cases.length + 1));
  await bank.press("End");
  assert.equal(await bank.getAttribute("aria-valuenow"), String(data.runs.length));
  await click(button("Next recording"));
  assert.equal(await bank.getAttribute("aria-valuenow"), "1");
  await choose("D1", 2);
  assert.match(await l("#hero-title").innerText(), /The server\s+refused it/);
  assert.match(
    await l(".summary").innerText(),
    /The gate let call #\d+ through\. The practice server refused it \(project refused 403\)/,
  );
  await click(button("View trace"));
  assert.match(await l(".trace-note").innerText(), /project refused 403/);
  assert.match(await l(".row-rec").last().innerText(), /project refused 403/);
  await close();
  await choose("P4");
  assert.equal(await l(".grip").isVisible(), true);
  assert.equal(await rail.getAttribute("aria-valuenow"), "1");
  assert.equal(await l(".keys .key:disabled").count(), 2);
  assert.equal(await l(".utilities button").count(), 3);
  const selectedRun = await l(".recorded a").first().getAttribute("href");
  await click(l(".recorded a").first());
  await focus(".recording h1");
  await page.goBack();
  await focus("#hero-title");
  assert.equal(await l(".recorded a").first().getAttribute("href"), selectedRun);
  // Leaving through the header keeps the newest pick too, not the one remembered before.
  await choose("D1", 2);
  await page.waitForFunction(() => history.state?.recording === "sonnet-v1:D1:r2");
  await click(l("header").getByRole("link", { name: "Results" }));
  await focus(".results h1");
  await page.goBack();
  await focus("#hero-title");
  assert.ok(decodeURIComponent(await l(".recorded a").first().getAttribute("href")).endsWith("sonnet-v1:D1:r2"));
  // Held stays visible on a light that also failed.
  const held = bank.locator(".lamp.f-held");
  assert.equal(await held.count(), 24);
  assert.match(await bank.locator(".lamp.f-held.failed").first().evaluate((e) => getComputedStyle(e).backgroundImage), /255, 85, 16/);
  await choose("N3");
  await status(/AWAITING APPROVAL.*CHANGE/is);
  await choose("N5", 3);
  await status(/AWAITING APPROVAL/i);
  assert.match(await l(".call-spec").textContent(), /2,600/);
  await click(button("Approve"));
  assert.match(await l(".receipt").innerText(), /Port.*10G.*2,600/s);
  await choose("P5");
  await status(/NO CALLS/i);
  await click(button("Paste log"));
  await focus(".log h1");
  await l(".paste textarea").fill("{not a log");
  await l(".paste-out .error").waitFor();
  assert.equal(await l(".paste textarea").getAttribute("aria-invalid"), "true");
  await click(l(".paste-samples .chip").first());
  assert.match(await l(".paste-sum").innerText(), /5\s+calls read/i);
  assert.equal(await l(".paste-out .error").count(), 0);
  assert.equal(await l('.paste-out [role="status"]').count(), 1);
  assert.equal(await l(".tape.static").evaluate((e) => !!e.closest('[aria-live],[role="status"]')), false);
  await fit();
  if (phone) {
    await click(button("Menu"));
    await close();
    assert.equal(await button("Menu").getAttribute("aria-expanded"), "false");
  }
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
  const id = "sonnet-v1:B2:r1";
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
  console.log(width, "replay, rules, log, results and deep links passed");
  await page.close();
}

(async () => {
  const browser = await browserType.launch({
    executablePath: engine === "chromium" ? process.env.CHROME : undefined,
    headless: true,
  });
  const url = process.argv[2];
  try {
    for (const [width, height, phone] of [
      [1440, 900, false],
      [390, 844, true],
      [320, 568, true],
      [768, 1024, true],
    ].slice(0, smoke ? 2 : undefined))
      await check(browser, width, height, phone, url);
    const cold = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await cold.route("**/*", async (route) => {
      await new Promise((r) => setTimeout(r, 350));
      await route.continue();
    });
    await cold.goto(url + "#/run/sonnet-v1%3AB2%3Ar1");
    await cold.locator(".recording h1:focus").waitFor();
    await cold.locator(".brand").tap();
    await cold.locator(".device").waitFor();
    await cold.getByRole("button", { name: "Hold", exact: true }).tap();
    await cold.locator(".impact").waitFor();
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
