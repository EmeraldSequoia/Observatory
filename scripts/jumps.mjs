// Drive the jumps (DEC-057, amended 2026-12-04) in a real browser:
//   1. the sun bay's sunrise and sunset are buttons; a press goes to the next
//      one after the dial's instant, the date line and the bay agree on where
//      it landed, and a second press moves on a day rather than sticking;
//   2. an open planet's RISE, PEAK and SET do the same for that planet;
//   3. a held clock stays held through a jump (DEC-051);
//   4. a planet with nothing to go to says so in plain words where it was
//      pressed, and the dial does not move.
// Screenshots each state at desktop (1440) and phone (390) sizes.
//
// usage: node scripts/jumps.mjs [http://127.0.0.1:4173/] [outDir]
// Uses the review pipeline's pinned Playwright (npm ci --prefix scripts/review).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const { chromium } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const target = new URL(url);
assert(["localhost", "127.0.0.1"].includes(target.hostname) && target.protocol === "http:", "drive a local preview only");
const out = resolve(process.argv[3] ?? "web/.shots/jumps");
/** 7:37 pm on Thursday 3 December 2026 at the station's clock (EST). */
const FIXED_TIME = "2026-12-04T00:37:00.000Z";
/** Saturn stands 10.6–16.8° north all of 2029: from 85°S it never rises. */
const NOWHERE = { time: "2029-01-15T12:00:00.000Z", station: { lat: -85, lon: 0 } };
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
];

const settle = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
const text = (page, sel) => page.locator(sel).evaluate((el) => el.textContent.trim());
/** "7:01" and "am" from any line that carries a clock time. */
const clockOf = (line) => {
  const m = /(\d{1,2}:\d{2})(?::\d{2})?\s?(am|pm|a|p)\b/.exec(line);
  assert(m, `no clock time in "${line}"`);
  return `${m[1]} ${m[2][0]}m`;
};
const dayOf = (line) => line.split(" · ")[0];

async function open(browser, vp, time, station) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile, hasTouch: vp.mobile,
    locale: "en-US", timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(`uncaught: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.clock.setFixedTime(new Date(time));
  await page.addInitScript((s) => {
    localStorage.clear();
    localStorage.setItem("day4-observatory.station", JSON.stringify(s));
  }, station);
  await page.goto(target.href, { waitUntil: "networkidle" });
  await page.locator("#rise").waitFor({ state: "visible" });
  await settle(page);
  return { context, page, errors };
}

const shot = async (page, file, full = false) => {
  await settle(page);
  await page.screenshot({ path: resolve(out, file), fullPage: full, animations: "disabled" });
  console.log(`shot ${file}`);
};

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    const say = (line) => console.log(`jumps: ${vp.name} ${line}`);
    const { context, page, errors } = await open(browser, vp, FIXED_TIME, { lat: 40, lon: -74 });
    await shot(page, `${vp.name}-stargazer.png`);

    /* ————— 1. the sun ————— */
    assert.equal(await page.locator("#rise").evaluate((el) => el.tagName), "BUTTON", "the sunrise line is a button");
    assert.match(await page.locator("#rise").getAttribute("aria-description"), /next sunrise/);
    assert.equal(dayOf(await text(page, "#when")), "Thu Dec 3");
    await page.locator("#rise").click();
    await settle(page);
    let when = await text(page, "#when");
    assert.equal(dayOf(when), "Fri Dec 4", `${vp.name}: the next sunrise after 7:37 pm is tomorrow's (${when})`);
    assert.equal(clockOf(when), clockOf(await text(page, "#rise")), `${vp.name}: the dial landed on the sunrise the bay shows`);
    assert.equal(await text(page, "#hero-k"), "Sunset in", `${vp.name}: at sunrise the countdown is to sunset`);
    say(`sunrise → ${when}, the bay reads ${await text(page, "#rise")}`);
    await page.locator("#rise").click();
    await settle(page);
    when = await text(page, "#when");
    assert.equal(dayOf(when), "Sat Dec 5", `${vp.name}: a second press moves on a day (${when})`);
    await page.locator("#set").click();
    await settle(page);
    when = await text(page, "#when");
    assert.equal(dayOf(when), "Sat Dec 5", `${vp.name}: the next sunset after sunrise is the same day (${when})`);
    assert.equal(clockOf(when), clockOf(await text(page, "#set")), `${vp.name}: the dial landed on the sunset the bay shows`);
    // Landed just past the sunset, so the countdown is to the next event, not
    // "Sunset in 0m" under a dial already at sunset.
    assert.equal(await text(page, "#hero-k"), "Sunrise in", `${vp.name}: at sunset the countdown is to sunrise`);
    say(`sunset → ${when}, the bay reads ${await text(page, "#set")}`);
    await shot(page, `${vp.name}-sun-jumped.png`);

    /* ————— 3. a held clock stays held ————— */
    await page.locator("#freeze").click();
    await page.locator("#rise").click();
    await settle(page);
    assert.equal(await page.locator("#freeze").getAttribute("aria-pressed"), "true", `${vp.name}: a jump released the hold`);
    assert.equal(dayOf(await text(page, "#when")), "Sun Dec 6", `${vp.name}: a held clock still jumps`);
    await page.locator("#freeze").click();
    await page.locator("#now").click();
    await settle(page);
    say("a held clock jumps and stays held");

    /* ————— 2. a planet ————— */
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("tab", { name: "Planets", exact: true }).click();
    await page.locator("#view-planets").waitFor({ state: "visible" });
    const detail = page.locator("#planet-detail-saturn");
    await detail.waitFor({ state: "visible" });
    const jump = (kind) => detail.locator(`.jump[data-jump="${kind}"]`);
    // The dial's own instant, to the second, as the shell writes it into the
    // SET TIME field on every paint (local wall time; the context is EST).
    const instant = async () => Date.parse(await page.locator("#time-input").inputValue());
    const HOUR = 3600000;
    for (const kind of ["peak", "set", "rise"]) {
      const t0 = await instant();
      await jump(kind).click();
      await settle(page);
      const t1 = await instant();
      assert(t1 > t0 && t1 - t0 < 25 * HOUR, `${vp.name}: Saturn's ${kind} went ${(t1 - t0) / HOUR}h, not to the next one`);
      const shown = await jump(kind).locator("b").evaluate((el) => el.textContent.trim());
      const landed = await text(page, "#when");
      // The row is the displayed day's pass (REQ-008): its rise is always the
      // instant a RISE jump lands on. A peak or set after midnight belongs to
      // the evening before's pass, so there the row shows the next pass and
      // the date line, not the row, says where the dial is.
      if (kind === "rise") {
        assert.equal(clockOf(landed), clockOf(shown), `${vp.name}: Saturn's rise landed at ${landed}, the row reads ${shown}`);
      }
      await jump(kind).click();
      await settle(page);
      const t2 = await instant();
      assert(t2 - t1 > 23 * HOUR && t2 - t1 < 25 * HOUR, `${vp.name}: a second ${kind} press went ${(t2 - t1) / HOUR}h`);
      say(`Saturn ${kind} → ${landed} (the row reads ${shown}); again → ${await text(page, "#when")}`);
    }
    await jump("peak").scrollIntoViewIfNeeded();
    await shot(page, `${vp.name}-planets-jumped.png`);
    assert.deepEqual(errors, [], `${vp.name}: page errors`);
    await context.close();

    /* ————— 4. nowhere to go ————— */
    const far = await open(browser, vp, NOWHERE.time, NOWHERE.station);
    await far.page.getByRole("tab", { name: "Planets", exact: true }).click();
    const fd = far.page.locator("#planet-detail-saturn");
    await fd.waitFor({ state: "visible" });
    const note = fd.locator(".jumpnote");
    assert.equal(await note.isVisible(), false, `${vp.name}: the note takes no room before a press`);
    const before = await text(far.page, "#when");
    await fd.locator('.jump[data-jump="rise"]').click();
    await settle(far.page);
    assert.equal(await note.textContent(), "Saturn does not rise here in the coming year.");
    assert.equal(await note.isVisible(), true, `${vp.name}: the note is shown where it was pressed`);
    assert.equal(await text(far.page, "#when"), before, `${vp.name}: a jump with nowhere to go moved the dial`);
    await fd.locator('.jump[data-jump="rise"]').scrollIntoViewIfNeeded();
    await shot(far.page, `${vp.name}-planets-nowhere.png`);
    say("85°S in 2029: Saturn's RISE says so in words and leaves the dial where it was");

    /* ————— 5. the note answers only its station and instant (Sol, #57; DEC-038) —————
       Sol's steps: with the note showing, go to Stargazer, move the station to
       40°N, come back. Saturn is still open, its readouts are 40°N's, and a
       note about 85°S beside them would contradict them. */
    const tab = (label) => far.page.getByRole("tab", { name: label, exact: true });
    await tab("Stargazer").click();
    await far.page.locator("#station").click();
    await far.page.locator("#lat-in").fill("40");
    await far.page.locator("#lon-in").fill("0");
    await far.page.locator("#set-station").click();
    await tab("Planets").click();
    await fd.waitFor({ state: "visible" });
    await settle(far.page);
    assert.equal(await note.isVisible(), false,
      `${vp.name}: after moving to 40°N the 85°S note still reads "${await note.textContent()}"`);
    say("a new station clears the note made at the old one");
    // And SET TIME: back at 85°S, the note again, then a typed date.
    await tab("Stargazer").click();
    await far.page.locator("#station").click();
    await far.page.locator("#lat-in").fill("-85");
    await far.page.locator("#lon-in").fill("0");
    await far.page.locator("#set-station").click();
    await tab("Planets").click();
    await fd.locator('.jump[data-jump="rise"]').click();
    await settle(far.page);
    assert.equal(await note.isVisible(), true, `${vp.name}: the note is back at 85°S`);
    await tab("Stargazer").click();
    await far.page.locator("#time-toggle").click();
    await far.page.locator("#time-input").fill("2029-06-15T12:00:30");
    await far.page.locator("#time-input").dispatchEvent("change");
    await tab("Planets").click();
    await settle(far.page);
    assert.equal(await note.isVisible(), false,
      `${vp.name}: after SET TIME the note made at the old instant still reads "${await note.textContent()}"`);
    say("SET TIME clears the note made at the old instant");
    assert.deepEqual(far.errors, [], `${vp.name}: page errors`);
    await far.context.close();
  }
  console.log("jumps: OK");
} finally {
  await browser.close();
}
