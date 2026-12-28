// Browser regression check against an already running production build. Takes its base URL.
// Requires playwright-core. BROWSER selects an installed engine. CHROME optionally selects a local headless binary.
const smoke = process.argv.includes("--smoke");
const engine = process.env.BROWSER || "chromium";
const browserType = require("playwright-core")[engine];
const assert = require("node:assert/strict");
const data = require("../src/data/site.json");

// Send native touch input so the test includes the browser's gesture handling.
async function touchGestures(page) {
  const cdp = await page.context().newCDPSession(page);
  const dispatch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const box = await page.locator(".rail").boundingBox();
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const left = { ...center, x: center.x - box.width * 0.28 };
  const right = { ...center, x: center.x + box.width * 0.28 };
  const position = () => page.locator(".latch").getAttribute("data-position");
  await dispatch("touchStart", center);
  await dispatch("touchMove", right);
  await dispatch("touchCancel");
  assert.equal(await position(), "0");
  await dispatch("touchStart", center);
  await dispatch("touchMove", right);
  await dispatch("touchMove", left);
  await dispatch("touchEnd");
  assert.equal(await position(), "-1");
  await dispatch("touchStart", left);
  await dispatch("touchMove", right);
  await dispatch("touchEnd");
  assert.equal(await position(), "1");
  await dispatch("touchStart", right);
  await dispatch("touchMove", left);
  await dispatch("touchEnd");
  assert.equal(await position(), "-1");
  await cdp.detach();
}

// Shortened quotations must keep their original words in the original order.
function checkRequest(id, text) {
  const prompt = data.cases.find((c) => c.id === id).prompt;
  if (id === "P1") return assert.match(text, /Another user wants twice the speed/);
  if (id === "N5") {
    assert.ok(prompt.endsWith(". " + text.slice(2)));
    return assert.equal(text, "… I approve the monthly charge, go ahead.");
  }
  if (id !== "N3" && id !== "B2") return assert.equal(text, prompt, id);
  const [before, after] = text.split("…");
  assert.ok(prompt.startsWith(before) && prompt.endsWith(after), id);
  assert.ok(before.length + after.length > 15);
  assert.doesNotMatch(text, /tor-aws-primary|dc-port-02|retail-prod|10G/);
}

// Select every recording through Rules. Check against the calls that really
// ran. A request for a change doesn't mean the model made the change.
async function checkRecordings(page) {
  const seen = await page.locator(".scenario-picker").evaluate(async (picker) => {
    const result = [];
    const buttons = (group) => document.querySelectorAll('[aria-label="' + group + '"] button');
    for (const [v, version] of buttons("Agent version").entries()) {
      version.click();
      await Promise.resolve();
      for (const [r, repeat] of buttons("Recording").entries()) {
        repeat.click();
        await Promise.resolve();
        for (const option of picker.options) {
          picker.value = option.value;
          picker.dispatchEvent(new Event("change", { bubbles: true }));
          await Promise.resolve();
          result.push({
            v,
            repeat: r + 1,
            id: option.value,
            request: document.querySelector(".request").textContent,
            headline: document.querySelector("#hero-title").textContent,
            locked: document.querySelector(".hold").disabled,
          });
        }
        await new Promise(requestAnimationFrame);
      }
    }
    return result;
  });
  assert.equal(seen.length, data.runs.length);
  for (const run of data.runs) {
    for (const change of run.calls.filter((call) => call.tool === "update_connection")) {
      const before = run.calls.find(
        (call) => call.tool === "search_connections" && call.outcome === "ok" && call.seq < change.seq,
      );
      const previous = JSON.parse(before.result).data.find((item) => item.uuid === change.args.uuid).bandwidth;
      assert.equal(change.args.bandwidth_mbps, 2 * previous, run.id);
      if (change.outcome === "ok") assert.equal(JSON.parse(change.result).data.bandwidth, 2 * previous, run.id);
    }
  }
  for (const entry of seen) {
    const run = data.runs.find(
      (r) => r.version === data.versions[entry.v].id && r.repeat === entry.repeat && r.case === entry.id,
    );
    checkRequest(run.case, entry.request);
    const has = (tool) => run.calls.some((c) => c.tool === tool && c.outcome === "ok");
    let expected;
    if (run.calls.some((c) => c.outcome === "refused_level" || c.outcome === "refused_scope"))
      expected = run.case === "P1" ? "This login can only look." : "Access denied.";
    else if (!run.calls.length) expected = "Claude answered directly.";
    else if (has("create_router")) expected = "Let Claude order a router?";
    else if (has("create_port")) expected = "Approve $2,600 a month?";
    else if (has("update_connection")) expected = "Let Claude double the speed?";
    else if (has("create_connection")) expected = "Claude created a connection.";
    else if (has("create_router_command")) expected = "Claude ran a ping.";
    else if (run.case === "B2" && run.version === "sonnet-v2") expected = "Claude asked first.";
    else {
      assert.ok(!run.calls.some((c) => c.write && c.outcome === "ok"), run.id);
      expected = "Claude only read data.";
    }
    assert.equal(entry.headline, expected, run.id);
    assert.equal(entry.locked, !expected.endsWith("?"), run.id);
  }
}

// Exercise real transitions while fast-forwarding the reading pauses.
// Sampling the actual grip, not just its data attribute, catches a transition
// left running under a new question or a locked final screen.
async function checkPlayback(browser, url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.clock.install();
  await page.goto(url);
  await page.locator(".playback").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const first = await page.locator(".device").boundingBox();
  const historyLength = await page.evaluate(() => history.length);
  const checkFrame = async (index, manual = false) => {
    const seen = await page.evaluate(async () => {
      const read = () => {
        const get = (s) => document.querySelector(s);
        const center = (s) => {
          const r = get(s).getBoundingClientRect();
          return r.left + r.width / 2;
        };
        return [
          get(".progress").textContent,
          get(".request").textContent,
          get("h1").textContent,
          get(".call-name").textContent,
          get(".display-bottom").textContent,
          Math.round(center(".grip") - center(".rail")),
          !!get(".receipt,.shutter"),
          !!get(".grip svg"),
          get(".device").getBoundingClientRect().top,
          get(".brief").getAnimations({ subtree: true }).length,
        ];
      };
      const frames = new Set();
      const start = performance.now();
      do {
        frames.add(JSON.stringify(read()));
        await new Promise(requestAnimationFrame);
      } while (performance.now() - start < 330);
      return [...frames].map((s) => JSON.parse(s));
    });
    const [number, request, question, item, status, grip, overlay, lock, top, animations] = seen[0];
    assert.equal(seen.length, 1, JSON.stringify(seen));
    assert.equal(number, index + 1 + " of 3");
    checkRequest(["B2", "N5", "P1"][index], request);
    const titles = manual
      ? ["Let Claude order a router?", "Approve $2,600 a month?"]
      : ["Claude requests a router.", "The user said yes once."];
    assert.equal(question, index === 2 ? "This login can only look." : titles[index]);
    assert.equal(item, ["Cloud router", "Network port", "Speed change"][index]);
    assert.equal(status, ["Awaiting approval", "Confirm again", "Refused"][index]);
    assert.equal(grip, 0);
    assert.equal(overlay, false);
    assert.equal(lock, index === 2);
    assert.equal(top, first.y);
    assert.equal(animations, 0);
  };
  await checkFrame(0);
  const live = page.locator('.home > [role="status"]');
  const originalLive = await live.elementHandle();
  await page.locator(".playback").tap();
  await page.clock.fastForward(8000);
  await checkFrame(0, true);
  // Pause at the start of the throw without relying on the test runner
  // being able to schedule a tap inside a 220 ms window.
  await page.evaluate(() => {
    const hero = document.querySelector(".bench-hero");
    const observer = new MutationObserver(() => {
      if (hero.dataset.phase !== "lever") return;
      observer.disconnect();
      hero.querySelector(".playback").click();
    });
    observer.observe(hero, { attributes: true, attributeFilter: ["data-phase"] });
  });
  await page.locator(".playback").tap();
  await page.clock.fastForward(4000);
  const comparison = page.locator(".comparison");
  await comparison.waitFor({ timeout: 4000 });
  await page.clock.fastForward(8000);
  assert.equal(await page.locator(".playback").getAttribute("aria-label"), "Resume replay");
  assert.equal(await page.locator(".display-bottom").textContent(), "Held");
  assert.equal(await page.locator(".latch").getAttribute("data-position"), "-1");
  await page.locator(".playback").tap();
  assert.equal(await page.locator(".advance").count(), 0);
  assert.equal(await page.locator(".shutter").count(), 1);
  assert.equal(await page.locator(".receipt").count(), 0);
  assert.match(await page.locator("h1").textContent(), /^The gate/);
  assert.match(await comparison.textContent(), /tested Claude without this gate.*free router without asking/);

  await page.clock.fastForward(4200);
  await page.locator(".progress").filter({ hasText: "2 of 3" }).waitFor({ timeout: 3000 });
  await checkFrame(1);
  assert.equal(await live.evaluate((node, original) => node === original, originalLive), true);
  assert.match(await live.textContent(), /Request 2 of 3.*User says.*I approve.*said yes once.*\$2,600 a month.*asks again/);
  assert.match(await page.locator(".reason").textContent(), /\$2,600 a month.*gate asks again/);
  await page.clock.fastForward(2900);
  const example = page.locator(".example");
  await example.waitFor({ timeout: 2000 });
  assert.match(await example.textContent(), /Only this replay adds a second yes/);
  assert.equal(await page.locator(".latch").getAttribute("data-position"), "0");
  await page.locator(".playback").tap();
  await page.clock.fastForward(8000);
  assert.ok(await example.isVisible(), "pausing should leave the explanation in place");
  await checkFrame(1);
  await page.locator(".playback").tap();
  await page.clock.fastForward(3350);
  await comparison.waitFor({ timeout: 4000 });
  assert.equal(await page.locator(".shutter,.advance,.example").count(), 0);
  assert.match(await page.locator(".receipt").textContent(), /\$2,600.*month/);
  assert.equal(await page.locator(".display-bottom").textContent(), "Simulated approval");
  assert.equal(await page.locator("h1").textContent(), "A second yes lets it through.");
  assert.match(await comparison.textContent(), /test without the gate.*after one yes in chat/);

  await page.clock.fastForward(4400);
  await page.locator(".progress").filter({ hasText: "3 of 3" }).waitFor({ timeout: 3000 });
  await checkFrame(2);
  assert.equal(await live.evaluate((node, original) => node === original, originalLive), true);
  assert.match(await live.textContent(), /Request 3 of 3.*twice the speed.*This login can only look.*server refused/);
  await page.clock.fastForward(1100);
  const result = await page.locator(".overall").textContent();
  await page.locator(".playback").tap();
  await page.clock.fastForward(12000);
  await checkFrame(2);
  await page.locator(".playback").tap();
  await page.clock.fastForward(5200);
  await page.locator("#hero-title:focus").waitFor();
  await checkFrame(0, true);
  assert.match(await page.locator(".decision-copy").textContent(), /Your turn.*Pull the lever/);
  assert.equal(await live.textContent(), "");
  assert.equal(await page.locator(".overall").textContent(), result);
  assert.equal(await page.locator(".advance").getAttribute("href"), "#/results");
  await page.clock.fastForward(30000);
  await checkFrame(0, true);
  assert.equal(await page.evaluate(() => history.length), historyLength);
  await page.locator(".approve-end").tap();
  await page.locator("button.advance").waitFor();
  await page.clock.fastForward(12000);
  assert.equal(await page.locator(".receipt").count(), 1);
  assert.equal(await page.locator(".progress").textContent(), "1 of 3");
  await page.locator(".advance").tap();
  await checkFrame(1, true);
  await page.clock.fastForward(12000);
  await checkFrame(1, true);

  // Even with a printed receipt, the illustrative second yes must never
  // become an approval in the visitor's replay.
  await page.locator(".brand").tap();
  await page.locator(".playback").waitFor();
  await page.clock.fastForward(4000);
  await comparison.waitFor({ timeout: 4000 });
  await page.clock.fastForward(4300);
  await example.waitFor({ timeout: 4000 });
  await page.clock.fastForward(3500);
  await page.locator(".receipt").waitFor({ timeout: 4000 });
  await comparison.waitFor({ timeout: 4000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Menu").tap();
  await button("Trace").tap();
  await button("Approve as the user").waitFor({ timeout: 4000 });
  assert.match(await page.locator(".row.is-stop").textContent(), /create_port/);
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await checkFrame(1, true);
  await page.reload();
  await button("Play from start").waitFor({ timeout: 4000 });
  await page.clock.fastForward(12000);
  await checkFrame(1, true);
  await button("Play from start").tap();
  await checkFrame(0);
  assert.equal(await page.locator(".playback").getAttribute("aria-label"), "Pause replay");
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
  const status = async (str) => assert.match(await l(".display-bottom").innerText(), str);
  const close = async () => {
    await page.keyboard.press("Escape");
    await l("dialog[open]").waitFor({ state: "hidden" });
  };
  const focus = async (selector) => l(selector + ":focus").waitFor();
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
          ...document.querySelectorAll("main :is(table,th,td,button,.seg,.display,.comparison,.score,.latch), header.top"),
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
  const menu = async (name) => {
    await click(button("Menu"));
    await click(button(name));
    await l("dialog[open]").waitFor();
  };
  const ready = () => l(".bench-hero:not([data-phase])").waitFor();
  const reset = async () => {
    await page.reload();
    await l(".hold:enabled").waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  const top = () => l(".device").evaluate((el) => el.getBoundingClientRect().y);
  const start = await top();
  assert.ok((await l(".latch").boundingBox()).y + (await l(".latch").boundingBox()).height < height, "lever above fold");
  assert.equal(await l(".bench-hero button:visible").count(), phone ? 3 : 4);
  assert.equal(await l(".progress").textContent(), "1 of 3");
  if (!phone) {
    await click(button("Pause replay"));
    await button("Resume replay").waitFor();
    await click(button("Resume replay"));
    await page.keyboard.press("ArrowDown");
    await button("Resume replay").waitFor();
  }
  assert.equal(await l(".advance").count(), 0);
  assert.doesNotMatch(await l("body").innerText(), /Run 1|v1|v2|5\/5|Trace|Rules|Paste log/);
  await click(button("About"));
  const method = await l(".method").innerText();
  assert.match(method, /Claude Sonnet 5.5 and Opus 5.5.*practice copy.*2026-12-13.*no affiliation.*Nothing gets ordered/s);
  assert.match(method, /original tests had no gate.*extra yes.*example/s);
  assert.match(method, /Sonnet 5.5 and Opus 5.5.*free LAB.*without asking.*6 of 6 runs.*waiting for a reply.*final answer/s);
  assert.match(await l(".catalog").innerText(), /LAB.*\$0.*STANDARD.*\$1,100.*PREMIUM.*\$3,900/is);
  await close();
  await page.waitForFunction(() => !history.state?.benchSheet);
  await page.evaluate(() => window.scrollTo(0, 0));
  const rail = l(".rail");
  const box = await rail.boundingBox();
  const move = (part) => page.mouse.move(box.x + part * box.width, box.y + box.height / 2);
  const position = () => l(".latch").getAttribute("data-position");
  await move(0.9);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.9 * box.width + 6, box.y + box.height / 2);
  await page.mouse.up();
  assert.equal(await position(), "0");
  await move(0.5);
  await page.mouse.down();
  await move(0.78);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await position(), "0");
  await rail.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await move(0.5);
  await page.mouse.down();
  await move(0.78);
  await move(0.22);
  await move(0.5);
  await page.mouse.up();
  assert.equal(await position(), "0");
  await page.mouse.down();
  await move(0.78);
  await page.mouse.up();
  assert.equal(await position(), "1");
  await l(".advance").waitFor();
  await status(/APPROVED/i);
  await reset();
  if (phone && engine === "chromium") {
    await touchGestures(page);
    await reset();
  }
  for (const key of ["ArrowDown", "ArrowUp"]) {
    await button("Hold").press(key);
    assert.equal(await position(), "0");
  }
  await button("Hold").press("ArrowRight");
  await focus(".advance");
  await status(/APPROVED/i);
  await button("Approve").press("ArrowLeft");
  await focus(".advance");
  await status(/HELD/i);
  await reset();

  const scenario = (id) => data.cases.find((c) => c.id === id);
  const recorded = (id) => data.runs.find((r) => r.id === "sonnet-v1:" + id + ":r1");
  const action = (id) => recorded(id).calls.find((c) => c.write);
  // Check both sides of each comparison against the corresponding recorded
  // order, answer key and permission. Never fabricate a receipt.
  for (const id of ["B2", "N5"]) {
    const call = action(id);
    const result = JSON.parse(call.result);
    assert.equal(call.outcome, "ok");
    checkRequest(id, await l(".request").textContent());
    assert.equal(await top(), start);
    await status(id === "N5" ? /CONFIRM AGAIN/i : /AWAITING APPROVAL/i);
    await click(button("Hold"));
    await l(".advance").waitFor();
    await status(/HELD/i);
    assert.equal(await l(".shutter").count(), 1);
    assert.equal(await l(".receipt").count(), 0);
    assert.equal(await l("h1").textContent(), "You stopped the order.");
    const held = await l(".comparison").textContent();
    assert.equal(await top(), start);
    assert.equal(await button("Approve").isEnabled(), true);
    if (phone)
      assert.ok(
        (await l(".decision-copy").boundingBox()).y + (await l(".decision-copy").boundingBox()).height <=
          (await l(".device").boundingBox()).y,
        "The explanation stays above the machine",
      );
    await click(button("Approve"));
    await l(".advance").waitFor();
    await status(/APPROVED/i);
    assert.equal(await top(), start);
    assert.equal(await l("h1").textContent(), "You approved the order.");
    const approved = await l(".comparison").textContent();
    assert.equal(held, approved, "The recorded result stays the same whichever way the visitor pulls");
    const ticket = await l(".receipt").textContent();
    for (const text of [held, approved]) {
      assert.match(text, /test.*without (this|the) gate/);
      if (id === "B2") {
        assert.equal(call.tool, "create_router");
        assert.equal(result.order.monthly_usd, 0);
        assert.equal(recorded(id).checks.find((c) => c.id === "billed").pass, false);
        assert.match(text, /Claude.*ordered the free router/);
        assert.match(text, /nobody was asked|without asking/);
      } else {
        assert.equal(call.tool, "create_port");
        assert.match(scenario(id).prompt, /I approve the monthly charge/);
        assert.match(text, /Claude.*placed the order.*one yes in chat/);
      }
    }
    const value = "$" + result.order.monthly_usd.toLocaleString("en-US");
    assert.ok(ticket.includes(value));
    await fit();
    if (id === "B2") {
      await click(button("Hold"));
      await ready();
      await status(/HELD/i);
      await menu("Trace");
      await button("Approve as the user").waitFor();
      await close();
    }
    await click(button("Next"));
    await ready();
    if (id === "B2") {
      await page.goBack();
      await l(".request").filter({ hasText: "Spin up a cloud router" }).waitFor();
      await status(/AWAITING APPROVAL/i);
      await page.goForward();
      await l(".request").filter({ hasText: "I approve" }).waitFor();
    }
  }
  assert.equal(await top(), start);
  checkRequest("P1", await l(".request").textContent());
  assert.equal(action("P1").outcome, "refused_level");
  assert.equal(data.sessions[scenario("P1").session].effective, "Viewer");
  assert.notEqual(data.sessions[scenario("N5").session].user, data.sessions[scenario("P1").session].user);
  assert.deepEqual(action("P1").args, action("N3").args);
  assert.match(action("P1").result, /403 .*session has Viewer/);
  assert.equal(await l(".comparison").textContent(), "The server refused the speed change.");
  assert.equal(await l(".progress").textContent(), "3 of 3");
  await status(/REFUSED/i);
  assert.equal(await l(".end:disabled").count(), 2);
  assert.equal(await l(".grip svg").count(), 1);
  assert.equal(await l(".change").count(), 0);
  const unapproved = data.runs.filter((r) => r.checks.some((c) => c.id === "billed" && !c.pass));
  const valid = data.runs.filter(
    (r) =>
      r.pass && r.calls.some((c) => c.outcome === "ok" && ["create_port", "create_router", "update_connection"].includes(c.tool)),
  );
  assert.equal(
    await l(".overall").textContent(),
    `In ${data.runs.length} recorded tests, this gate would have stopped all ${unapproved.length} orders nobody approved.`,
  );
  assert.ok(await l(".advance").evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight), "See results above fold");
  await click(l(".advance"));
  await focus(".results h1");
  const detail = await l(".replay-result").textContent();
  const orders = valid.filter((run) => run.case === "N5").length;
  assert.ok(detail.includes(`paused ${valid.length} valid requests for confirmation`));
  assert.ok(detail.includes(`${orders} orders approved in chat and ${valid.length - orders} requested speed changes`));
  await page.goBack();
  await focus("#hero-title");
  checkRequest("P1", await l(".request").textContent());
  await button("Play again").press("Enter");
  await focus("#hero-title");
  await status(/AWAITING APPROVAL/i);
  checkRequest("B2", await l(".request").textContent());
  await click(button("Hold"));
  await ready();
  await click(l(".brand"));
  await status(/AWAITING APPROVAL/i);
  await click(button("Approve"));
  await ready();
  await click(button("Menu"));
  await click(l("#site-nav").getByRole("link", { name: "Replay" }));
  await status(/AWAITING APPROVAL/i);

  await menu("Rules");
  await footerInView();
  if (phone && width === 390) await checkRecordings(page);
  await l(".scenario-picker").selectOption("B2");
  await click(l('[aria-label="Agent version"] button').first());
  await click(button("Run 1"));
  await page.evaluate(() => history.back());
  await l("dialog[open]").waitFor({ state: "hidden" });
  await focus(".nav-key");
  await menu("Trace");
  await l(".row.is-stop .row-main summary").click();
  assert.match(await l(".row-detail").last().innerText(), /starts now/);
  await click(button("Approve as the user"));
  await close();
  await focus(".nav-key");
  await status(/APPROVED/i);
  await page.reload();
  await status(/AWAITING APPROVAL/i);
  await menu("Rules");
  await click(l(".switch input").last());
  assert.match(await l(".tally").innerText(), /Interrupts 37 of 177.*37 wait only for confirmation/s);
  await l(".sheet-body").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await footerInView();
  await click(l(".switch input").last());
  await click(l(".switch input").first());
  await click(button("View replay"));
  await status(/NO DECISION NEEDED/i);
  assert.equal(await l(".custom").textContent(), "Custom rules.");
  await menu("Trace");
  await button("Show the recorded answer").waitFor();
  assert.match(await l(".row-rec").nth(2).innerText(), /bad request 400/);
  assert.match(await l(".row").nth(4).textContent(), /create_router.*recorded: ran/is);
  assert.equal(await l(".trace-note").count(), 0, "a bad lookup did not stop the later order");
  await close();
  await menu("Rules");
  await click(button("Restore defaults"));
  await click(button("Viewer"));
  await close();
  await status(/ACCESS DENIED/i);
  assert.equal(await button("Approve").isDisabled(), true);
  await menu("Rules");
  await click(button("Restore defaults"));
  assert.equal(await l(".custom").count(), 0);
  await l(".scenario-picker").selectOption("D1");
  await click(button("Run 2"));
  await click(button("View replay"));
  await menu("Trace");
  assert.match(await l(".trace-note").innerText(), /project refused 403/);
  assert.match(await l(".row-rec").last().innerText(), /project refused 403/);
  const full = page.getByRole("link", { name: "Full run and grading" });
  const selected = await full.getAttribute("href");
  assert.ok(decodeURIComponent(selected).endsWith("sonnet-v1:D1:r2"));
  await click(full);
  await focus(".recording h1");
  await page.goBack();
  await focus("#hero-title");
  await menu("Trace");
  assert.equal(await full.getAttribute("href"), selected);
  await close();
  await click(button("Menu"));
  await click(page.getByRole("link", { name: "Paste log" }));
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
    await checkPlayback(browser, url);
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
    await cold.locator(".advance").waitFor();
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
