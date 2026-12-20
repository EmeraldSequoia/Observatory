// DEC-062 — run against the local production preview, including a physical pointer hold.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert.equal(url.protocol, "http:");
assert(["localhost", "127.0.0.1"].includes(url.hostname));
const out = "web/.shots/observing";
await mkdir(out, { recursive: true });
const engine = process.argv[3] === "webkit" ? webkit : chromium;
const browser = await engine.launch();
try {
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820], [320, 720]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true,
      timezoneId: "UTC", reducedMotion: "no-preference" });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: 0 })));
    // Track the screen direction of the Moon's terminator at a fixed instant.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const arc = proto.arc;
      proto.arc = function (...args) {
        if (this.canvas.id === "sky" && this.globalAlpha === 0.85 && args[3] === -Math.PI / 2) {
          const { a, b } = this.getTransform();
          window.earthShadow = Math.atan2(b, a);
        }
        return arc.apply(this, args);
      };
      const moveTo = proto.moveTo;
      proto.moveTo = function (x, y) {
        if (this.canvas.id === "sky" && this.lineCap === "round" && x < 0 &&
            Math.abs(y / x - 0.42 / 0.66) < 1e-8) {
          window.crossUp = this.getTransform().d > 0;
        }
        return moveTo.call(this, x, y);
      };
      const ellipse = CanvasRenderingContext2D.prototype.ellipse;
      CanvasRenderingContext2D.prototype.ellipse = function (...args) {
        if (this.canvas.id === "sky" && args[5] === Math.PI / 2 && args[6] === -Math.PI / 2) {
          const { a, b } = this.getTransform();
          window.moonAngle = Math.atan2(b, a);
        }
        return ellipse.apply(this, args);
      };
    });
    await page.goto(url.href, { waitUntil: "networkidle" });
    const instant = () => page.locator("#when").innerText();
    await page.locator("#freeze").tap();
    const tools = page.locator("#observing-toggle");
    const setTime = await page.locator("#time-toggle").boundingBox();
    assert.equal((await tools.boundingBox()).y, setTime.y, "tools must share the existing rail");
    await tools.tap();
    assert.equal(await tools.getAttribute("aria-expanded"), "true");
    if (width >= 721) {
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const dial = await page.locator("#sky").boundingBox();
      assert(dial.width >= 320, `open tools at ${width}: dial shrank to ${dial.width}px`);
      assert(await page.evaluate(() => {
        const end = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) - innerHeight;
        if (end <= 0) return true;
        const start = scrollY;
        scrollTo(0, end);
        const reached = Math.abs(scrollY - end) <= 1 && getComputedStyle(document.documentElement).overflowY !== "hidden";
        scrollTo(0, start);
        return reached;
      }), "expanded tools must allow scrolling to the bottom of the page");
    }
    for (const id of ["sun-bearing", "moon-bearing"]) assert.match(await page.locator("#" + id).innerText(), /az [0-9]+°/);
    assert.match(await page.locator("#twilight").innerText(), /Dawn .*am .*Dusk .*pm/);
    await page.locator("#gauge-toggle").click();
    const direction = id => page.locator("#" + id).evaluate(n => n.transform.baseVal.getItem(0).angle);
    await page.waitForFunction(() => document.querySelector("#alt-needle").hasAttribute("transform"));
    assert(Math.abs(await direction("alt-needle") + 73.438) < 0.1, "solar altitude needle reversed");
    assert(Math.abs(await direction("az-needle") - 178.538) < 0.1, "solar compass incorrect");
    await page.locator("#gauge-body").selectOption({ label: "Moon" });
    assert.match(await page.locator("#gauge-reading").innerText(), /Moon .*az 93°/);
    assert(Math.abs(await direction("az-needle") - 93.107) < 0.1, "choice left stale compass");
    await page.locator("#gauge-body").selectOption({ label: "Mars" });
    assert(Math.abs(await direction("az-needle") - 247.14) < 0.1, "planet compass incorrect");
    await page.locator("#gauge-toggle").click();
    for (const id of ["moon-rise", "moon-set", "moon-peak", "sun-peak"]) {
      const before = await instant();
      await page.locator("#" + id).tap();
      assert.notEqual(await instant(), before, id + " did not jump");
      assert.equal(await page.locator("#freeze").getAttribute("aria-pressed"), "true");
    }
    const before = await instant();
    await page.locator("#next-year").tap();
    assert.notEqual(await instant(), before);
    await page.locator("#prev-year").tap();
    assert.equal(await instant(), before);
    await page.locator("#play").tap();
    await page.locator("#gauge-toggle").tap();
    assert.equal(await page.locator("#play").getAttribute("aria-pressed"), "true", "opening gauges stopped playback");
    await page.locator("#gauge-body").selectOption({ label: "Sun" });
    assert.equal(await page.locator("#play").getAttribute("aria-pressed"), "true", "switching objects stopped playback");
    assert(await page.locator("#gauge-body").evaluate(e => parseFloat(getComputedStyle(e).fontSize) >= 16));
    const angle = await direction("alt-needle");
    await page.waitForFunction(a => document.querySelector("#alt-needle").transform.baseVal.getItem(0).angle !== a, angle);
    await page.locator("#gauge-toggle").tap();
    const start = await instant();
    await page.waitForFunction((v) => document.querySelector("#when").innerText !== v, start);
    await page.locator("#play").tap();
    const paused = await instant();
    await page.waitForTimeout(800);
    assert.equal(await instant(), paused);
    await page.locator("#reverse").tap();
    assert.notEqual(await instant(), paused);
    await page.locator("#now").tap();
    assert.equal(await page.locator("#reverse").getAttribute("aria-pressed"), "false");
    await page.locator("#play").tap();
    await page.locator("#tab-day4").press("ArrowRight");
    assert.equal(await page.locator("#play").getAttribute("aria-pressed"), "false", "keyboard tab switch left playback running");
    await page.locator("#tab-constellations").press("ArrowLeft");
    await page.locator("#now").tap();
    const arrow = page.getByRole("button", { name: "Forward one hour", exact: true });
    await arrow.hover();
    await page.mouse.down();
    await page.waitForFunction(() => document.querySelector("#when").innerText.includes("2:00:00 pm"));
    await page.mouse.up();
    const released = await instant();
    await page.waitForTimeout(500);
    assert.equal(await instant(), released);
    assert.match(released, /2:00:00 pm/, "release added a step");
    await page.locator("#now").tap();
    const shadow = await page.evaluate(() => window.earthShadow);
    assert.equal(await page.evaluate(() => window.crossUp), true);
    const noonAngle = await page.evaluate(() => window.moonAngle);
    await page.evaluate(() => { window.moonAngle = window.earthShadow = window.crossUp = null; });
    await page.locator("#midnight").check();
    await page.waitForFunction(() => typeof window.moonAngle === "number");
    const midnightAngle = await page.evaluate(() => window.moonAngle);
    assert(Math.cos(midnightAngle - noonAngle) > 0.99999, "midnight-up rotated the Moon phase");
    assert.equal(await page.evaluate(() => window.crossUp), true, "midnight-up inverted the cross");
    const otherShadow = await page.evaluate(() => window.earthShadow);
    assert(Math.cos(otherShadow - shadow) < -0.99999, "night hemisphere did not follow the Sun");
    await page.locator("#observing").scrollIntoViewIfNeeded();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: out + "/" + width + ".png", fullPage: true });
    await page.reload({ waitUntil: "networkidle" });
    assert(await page.locator("#midnight").isChecked(), "orientation did not persist");
    const sky = page.locator("#sky");
    await page.evaluate(() => scrollTo(0, 0));
    const box = await sky.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    let radius = 0;
    for (let f = 0.25; f < 0.5; f += 0.005) {
      await page.mouse.move(x, y + box.width * f);
      if (await sky.evaluate((el) => el.style.cursor === "grab")) {
        radius = box.width * (f + 0.015);
        break;
      }
    }
    assert(radius, "noon Sun must be draggable at the bottom with midnight up");
    // WebKit rounds delivered pointer positions. Measure the actual arc rather
    // than assuming a fractional CSS centre was delivered at both ends.
    await sky.evaluate(el => {
      window.arc = [];
      for (const event of ["pointerdown", "pointermove"]) el.addEventListener(event, e => {
        if (!e.buttons) return;
        const rect = el.getBoundingClientRect();
        const r = el.width / (2 * Math.min(devicePixelRatio, 2));
        window.arc.push(Math.atan2(e.clientY - rect.top - r, e.clientX - rect.left - r));
      });
    });
    await page.mouse.move(x, y + radius);
    await page.mouse.down();
    await page.mouse.move(x - radius, y, { steps: 12 });
    await page.mouse.up();
    const arc = await page.evaluate(() => window.arc);
    const turn = (arc.at(-1) - arc[0] + Math.PI * 2) % (Math.PI * 2);
    assert(Math.abs(turn - Math.PI / 2) < 2 / radius, "expected a quarter-turn drag");
    const time = (await instant()).match(/(\d+):(\d+):(\d+) pm/);
    assert(time, "drag must reach the evening");
    const seconds = Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]);
    assert(Math.abs(seconds - turn * 43200 / Math.PI) <= 1, "clock did not follow the delivered arc");
    assert.deepEqual(errors, []);
    await page.close();
    console.log(engine.name(), width, "observing controls passed");
  }
  // DEC-060, DEC-062. Cross New Year on the station clock while the
  // device is still on December 31. Check the editable instant both ways.
  for (const [city, utc] of [
    ["Tokyo", "2026-12-31T14:59:59Z"],
    ["London", "2026-12-31T23:59:59Z"],
    ["Dallas", "2027-01-01T05:59:59Z"],
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 },
      timezoneId: "America/Los_Angeles", hasTouch: true, isMobile: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date(utc));
    await page.goto(url.href, { waitUntil: "networkidle" });
    await page.locator("#station").tap();
    await page.locator("#city-in").fill(city);
    await page.locator("#city-opt-0").tap();
    assert.equal(await page.locator("#station").innerText(), city);
    await page.locator("#freeze").tap();
    await page.locator("#time-toggle").tap();
    const field = page.locator("#time-input");
    const last = "2026-12-31T23:59:59";
    assert.equal(await field.inputValue(), last, city);
    await page.getByRole("button", { name: "Forward one second", exact: true }).tap();
    assert.match(await field.inputValue(), /^2027-01-01T00:00(:00)?$/, city);
    assert.match(await page.locator("#when").innerText(), /^Fri Jan 1, 2027 · 12:00:00 am$/, city);
    await page.getByRole("button", { name: "Back one second", exact: true }).tap();
    assert.equal(await field.inputValue(), last, city);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(engine.name(), city, "New Year round trip passed");
  }
} finally {
  await browser.close();
}
