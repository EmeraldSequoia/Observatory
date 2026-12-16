// Drive a touch pick in the city search (DEC-060) the way a thumb does it, in
// Chromium and in WebKit, at 390x844 and 820x1180:
//   1. open the station, type "tokyo" with the field focused;
//   2. tap the part of the first result that is on screen. On a 390x844 phone
//      the list opens at the bottom edge and only the top of the first row
//      shows, so the touch is aimed at that slice by coordinates. A locator
//      tap would scroll the row into view first and test a different page;
//   3. the tap must arrive as a click on the row, with the search field still
//      focused through the press (the keyboard stays up on a phone), and the
//      station must become Tokyo on Tokyo's clock.
//
// The defect this guards: the row cancelled `pointerdown` to keep the field
// focused. WebKit then delivers the touch and never the click, so the tap
// picked nothing. Chromium still clicked, which is why citysearch.mjs
// (Chromium only) passed.
//
// usage: node scripts/citytap.mjs [http://127.0.0.1:4173/]
// Uses the review pipeline's pinned Playwright (npm ci --prefix scripts/review).
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const target = new URL(url);
assert(["localhost", "127.0.0.1"].includes(target.hostname) && target.protocol === "http:", "drive a local preview only");
/** 7:37 pm Thursday 3 Dec 2026 in New York = 9:37 am Friday 4 Dec in Tokyo. */
const FIXED_TIME = "2026-12-04T00:37:00.000Z";
const ENGINES = ["chromium", "webkit"];
const VIEWPORTS = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
];
/** The least of a row that counts as a target a thumb can find. */
const MIN_VISIBLE = 12;

const text = (page, sel) => page.locator(sel).evaluate((el) => el.textContent.trim());

for (const engine of ENGINES) {
  const browser = await playwright[engine].launch();
  try {
    for (const vp of VIEWPORTS) {
      const say = (line) => console.log(`citytap: ${engine} ${vp.name} ${line}`);
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2,
        isMobile: true, hasTouch: true,
        locale: "en-US", timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errors = [];
      // WebKit raises a ResizeObserver notice as an error whenever the layout
      // moves under the stage's observer (touch.mjs meets the same one). It is
      // not this driver's subject; any other uncaught error fails the run.
      page.on("pageerror", (e) => {
        if (!/^ResizeObserver loop completed with undelivered notifications/.test(e.message)) errors.push(`uncaught: ${e.message}`);
      });
      page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
      await page.clock.setFixedTime(new Date(FIXED_TIME));
      await page.addInitScript(() => {
        localStorage.clear();
        localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: -74 }));
      });
      await page.goto(target.href, { waitUntil: "networkidle" });
      await page.locator("#rise").waitFor({ state: "visible" });
      // The city list is in once the station is named by a city.
      await page.waitForFunction(() => !/^\d+\.\d°/.test(document.getElementById("station").textContent.trim()));

      await page.locator("#station").tap();
      await page.locator("#stationbar").waitFor({ state: "visible" });
      assert.equal(await page.evaluate(() => document.activeElement?.id), "city-in", "opening the station focuses the search");
      await page.locator("#city-in").fill("boston");
      await page.locator("#city-opt-0 .d").waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.match(await text(page, "#city-opt-0 .d"), /Massachusetts/i);
      assert(await page.locator("#city-list .n, #city-list .d").evaluateAll(nodes =>
        nodes.every(el => el.scrollWidth <= el.clientWidth)), "Boston result text spills outside its column");
      await page.locator("#city-in").fill("");
      await page.locator("#city-in").pressSequentially("tokyo", { delay: 20 });
      await page.locator("#city-opt-0").waitFor({ state: "attached" });
      assert.equal(await text(page, "#city-opt-0 .n"), "Tokyo");

      if (vp.width === 820) {
        await page.evaluate(() => new Promise(done =>
          requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const dial = await page.locator("#sky").boundingBox();
        assert(dial && dial.width >= 320, "open station editor shrinks tablet dial below 320px");
      }
      const sizes = await page.locator("#city-list .n, #city-list .d").evaluateAll(nodes =>
        nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
      assert(sizes.length >= 2 && sizes.every(size => size >= 12), "city names and details need at least 12px");

      // Where the first row is on screen, without moving the page to find out.
      const row = await page.evaluate(() => {
        const r = document.getElementById("city-opt-0").getBoundingClientRect();
        window.__tap = { events: [], focusAtClick: null };
        for (const type of ["touchstart", "touchend", "click"]) {
          document.addEventListener(type, (e) => {
            if (!(e.target instanceof Element) || e.target.closest("#city-opt-0") === null) return;
            window.__tap.events.push(type);
            if (type === "click") window.__tap.focusAtClick = document.activeElement?.id ?? "";
          }, true);
        }
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vw: innerWidth, vh: innerHeight, scrollY };
      });
      const top = Math.max(row.top, 0);
      const bottom = Math.min(row.bottom, row.vh);
      const visible = bottom - top;
      assert(visible >= MIN_VISIBLE, `first result shows ${visible.toFixed(1)}px on screen; nothing to tap`);
      const x = (Math.max(row.left, 0) + Math.min(row.right, row.vw)) / 2;
      const y = top + visible / 2;
      const under = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("#city-opt-0") !== null, [x, y]);
      assert(under, `the point (${x.toFixed(0)}, ${y.toFixed(0)}) is not on the first result`);

      await page.touchscreen.tap(x, y);
      // Long enough for a click that follows the touch; a missing one is the defect.
      await page.waitForFunction(() => window.__tap.events.includes("click"), null, { timeout: 2000 }).catch(() => {});
      const tap = await page.evaluate(() => ({ ...window.__tap, scrollY }));
      assert.equal(tap.scrollY, row.scrollY, "the page scrolled: the tap was not on the row as shown");
      assert(tap.events.includes("touchstart"), `no touch reached the row (${tap.events.join(", ") || "no events"})`);
      assert(tap.events.includes("click"),
        `the touch landed (${tap.events.join(", ")}) but no click followed: a tap on a city picks nothing`);
      assert.equal(tap.focusAtClick, "city-in", "the search field lost focus during the press");

      await page.locator("#stationbar").waitFor({ state: "hidden" });
      assert.equal(await text(page, "#station"), "Tokyo");
      assert.equal(await text(page, "#timeline"), "9:37 am");
      assert.match(await text(page, "#zone"), /^(GMT\+9|JST)$/);
      assert.deepEqual(errors, [], errors.join("\n"));
      say(`${vp.width}x${vp.height}: tapped (${x.toFixed(0)}, ${y.toFixed(0)}), ${visible.toFixed(0)}px of the row on screen; picked Tokyo, ${await text(page, "#timeline")}`);
      await page.locator("#station").click();
      await page.locator("#city-in").fill("Thiruvananthapuram");
      await page.locator("#city-opt-0").click();
      assert.equal(await text(page, "#station"), "Thiruvananthapuram");
      for (const width of vp.width === 390 ? [320, 360, 390, 430] : [vp.width]) {
        await page.setViewportSize({ width, height: vp.height });
        assert(await page.locator("#station").evaluate(el => {
          const box = el.getBoundingClientRect();
          return el.scrollWidth <= el.clientWidth && box.right <= innerWidth;
        }), `selected city name spills outside the station at ${width}px`);
      }
      assert.deepEqual(errors, [], errors.join("\n"));
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
console.log("citytap: all checks passed");
