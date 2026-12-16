// Drive the city search (DEC-060) in a real browser, on a New York device:
//   1. the station is named by the nearest city once the city file is in;
//   2. opening the station puts the reader in the search; results are 44px
//      targets; arrow keys and Enter pick one;
//   3. a picked city brings its own clock — Tokyo's date and time, its zone
//      named, a note saying how it differs from the device — and keeps it
//      across a reload;
//   4. a search with no match says so;
//   5. with the network cut, search still answers and a tap picks a city;
//   6. typed coordinates keep the device's clock and are named by the
//      nearest city in miles and a direction (17 km N of Lubbock);
//   7. when the city file cannot be fetched, and
//   8. when it arrives but fails its check (one index out of range), the
//      station stays named by coordinates, search says the list is not
//      loaded, typed coordinates still set the station, and nothing throws.
// Screenshots each state at desktop (1440) and phone (390) sizes.
//
// usage: node scripts/citysearch.mjs [http://127.0.0.1:4173/] [outDir]
// Uses the review pipeline's pinned Playwright (npm ci --prefix scripts/review).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const { chromium } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");

const url = process.argv[2] ?? "http://127.0.0.1:4173/";
const target = new URL(url);
assert(["localhost", "127.0.0.1"].includes(target.hostname) && target.protocol === "http:", "drive a local preview only");
const out = resolve(process.argv[3] ?? "web/.shots/citysearch");
/** 7:37 pm Thursday 3 Dec 2026 in New York = 9:37 am Friday 4 Dec in Tokyo. */
const FIXED_TIME = "2026-12-04T00:37:00.000Z";
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
];

const settle = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
const text = (page, sel) => page.locator(sel).evaluate((el) => el.textContent.trim());
const COORDS = /^\d+\.\d°[NS] \d+\.\d°[EW]$/;

async function open(browser, vp, prepare = async () => {}) {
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
  await page.clock.setFixedTime(new Date(FIXED_TIME));
  // Seed a typed station once per tab, so a reload shows what was saved.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded") === null) {
      localStorage.clear();
      localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: -74 }));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await prepare(page);
  await page.goto(target.href, { waitUntil: "networkidle" });
  await page.locator("#rise").waitFor({ state: "visible" });
  await settle(page);
  return { context, page, errors };
}

const CITY_FILE = "**/cities/cities.json";
/** With no usable city file the app carries on by coordinates (DEC-060). */
async function withoutList(browser, vp, name, prepare, allowed) {
  let asked = 0;
  const { context, page, errors } = await open(browser, vp, async (p) => {
    await p.route(CITY_FILE, async (route) => {
      asked += 1;
      await prepare(route);
    });
  });
  assert.equal(asked, 1, `${name}: the city file is asked for exactly once`);
  await settle(page);
  assert.match(await text(page, "#station"), COORDS, `${name}: the station is named by its coordinates`);
  await page.locator("#station").click();
  await page.locator("#stationbar").waitFor({ state: "visible" });
  await page.locator("#city-in").pressSequentially("tokyo", { delay: 10 });
  await page.waitForFunction(() => document.getElementById("station-status").textContent.includes("city list not loaded"));
  assert.equal(await text(page, "#station-status"), "city list not loaded — enter coordinates");
  assert.equal(await page.locator("#city-list .city-opt").count(), 0, `${name}: no result is offered`);
  assert.equal(await page.locator("#city-list").isHidden(), true);
  await page.locator("#lat-in").fill("33.733");
  await page.locator("#lon-in").fill("-101.86");
  await page.locator("#set-station").click();
  await page.locator("#stationbar").waitFor({ state: "hidden" });
  assert.equal(await text(page, "#station"), "33.7°N 101.9°W", `${name}: typed coordinates still set the station`);
  assert.equal(await text(page, "#timeline"), "7:37 pm");
  assert.deepEqual(errors.filter((e) => !allowed.test(e)), [], errors.join("\n"));
  await context.close();
}

const shot = async (page, file, full = false) => {
  await settle(page);
  await page.screenshot({ path: resolve(out, file), fullPage: full, animations: "disabled" });
  console.log(`shot ${file}`);
};
/** Bring the station bay into view for a screenshot of it. */
const toStation = (page) => page.locator("#station-bay").evaluate((el) => el.scrollIntoView({ block: "center" }));
const box = async (page, sel) => (await page.locator(sel).first().boundingBox()) ?? { width: 0, height: 0 };

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    const say = (line) => console.log(`citysearch: ${vp.name} ${line}`);
    const { context, page, errors } = await open(browser, vp);

    // 1. Named by the nearest city once the list is in, not by coordinates.
    await page.waitForFunction(() => !/^\d+\.\d°/.test(document.getElementById("station").textContent.trim()));
    const named = await text(page, "#station");
    assert.doesNotMatch(named, COORDS);
    assert.match(named, /^(\d+ mi (N|NE|E|SE|S|SW|W|NW) of .+|[^\d].*)$/);
    assert.match(await page.locator("#station").getAttribute("aria-description"), /40\.0°N 74\.0°W/);
    assert.equal(await text(page, "#timeline"), "7:37 pm");
    say(`typed 40N 74W is "${named}", on the device clock (${await text(page, "#zone")})`);

    // 2. Opening the station puts the reader in the search.
    await page.locator("#station").click();
    await page.locator("#stationbar").waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => document.activeElement?.id), "city-in");
    const field = await box(page, "#city-in");
    assert(field.height >= 44, `search field ${field.height}px tall`);
    await page.locator("#city-in").pressSequentially("tokyo", { delay: 20 });
    await page.locator("#city-list .city-opt").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("#city-in").getAttribute("aria-expanded"), "true");
    const first = await text(page, "#city-list .city-opt:first-child .n");
    assert.equal(first, "Tokyo");
    assert.match(await text(page, "#city-list .city-opt:first-child .d"), /JP · (GMT\+9|JST)/);
    const opts = await page.locator("#city-list .city-opt").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of opts) assert(h >= 44, `result ${h}px tall`);
    await toStation(page);
    await shot(page, `${vp.name}-results.png`);
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.locator("#city-in").getAttribute("aria-activedescendant"), "city-opt-0");
    assert.equal(await page.locator("#city-opt-0").getAttribute("aria-selected"), "true");
    await page.keyboard.press("Enter");
    say(`search: ${opts.length} results for "tokyo", each ≥44px; ArrowDown + Enter picks`);

    // 3. Tokyo's own clock, named, and noted against the device.
    await page.locator("#stationbar").waitFor({ state: "hidden" });
    assert.equal(await text(page, "#station"), "Tokyo");
    assert.equal(await text(page, "#timeline"), "9:37 am");
    assert.match(await text(page, "#when"), /^Fri Dec 4 · 9:37/);
    assert.match(await text(page, "#zone"), /^(GMT\+9|JST)$/);
    assert.equal(await text(page, "#zone-note"), "readouts on Tokyo time (Asia/Tokyo) — 14h ahead of this device");
    assert.match(await page.locator("#station").getAttribute("aria-description"), /Tokyo, Tokyo, JP · 35\.\d°N 139\.\d°E · (GMT\+9|JST), Asia\/Tokyo/);
    await shot(page, `${vp.name}-tokyo.png`);
    say(`picked: Tokyo, "${await text(page, "#when")}", zone ${await text(page, "#zone")}`);

    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#rise").waitFor({ state: "visible" });
    await settle(page);
    assert.equal(await text(page, "#station"), "Tokyo");
    assert.equal(await text(page, "#timeline"), "9:37 am");
    assert.match(await text(page, "#zone"), /^(GMT\+9|JST)$/);
    say("after reload: still Tokyo, on Tokyo's clock");

    await page.locator("#station").click();
    await page.locator("#set-station").click();
    await page.locator("#stationbar").waitFor({ state: "hidden" });
    assert.equal(await text(page, "#timeline"), "9:37 am", "unchanged city keeps its clock");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("day4-observatory.station")).tz), "Asia/Tokyo");

    // 4. No match says so, in the status line, and shows no list.
    await page.locator("#station").click();
    await page.locator("#city-in").pressSequentially("qqqzzz", { delay: 10 });
    await page.waitForFunction(() => document.getElementById("station-status").textContent.includes("no city matches"));
    assert.equal(await text(page, "#station-status"), "no city matches “qqqzzz”");
    assert.equal(await page.locator("#city-list").isHidden(), true);
    await toStation(page);
    await shot(page, `${vp.name}-nomatch.png`);
    say("no match: says so");

    // 5. Network cut: search still answers, a tap or click picks.
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await context.setOffline(true);
    await page.locator("#city-in").fill("");
    await page.locator("#city-in").pressSequentially("auckl", { delay: 10 });
    const auck = page.locator("#city-list .city-opt").first();
    await auck.waitFor({ state: "visible" });
    assert.equal(await text(page, "#city-list .city-opt:first-child .n"), "Auckland");
    if (vp.mobile) await auck.tap(); else await auck.click();
    await page.locator("#stationbar").waitFor({ state: "hidden" });
    assert.equal(await text(page, "#station"), "Auckland");
    // 00:37Z is 1:37 pm NZDT (UTC+13) on Friday 4 December.
    assert.equal(await text(page, "#timeline"), "1:37 pm");
    assert.match(await text(page, "#when"), /^Fri Dec 4 · 1:37/);
    assert.deepEqual(requests, [], `requests while offline: ${requests.join(", ")}`);
    await context.setOffline(false);
    say("offline: searched and picked Auckland with no request made");

    // 6. Typed coordinates keep the device clock and are named by distance.
    await page.locator("#station").click();
    const oldLat = await page.locator("#lat-in").inputValue();
    const oldLon = await page.locator("#lon-in").inputValue();
    // 17 km due north of Lubbock: past the 16 km radius, so miles and a direction.
    await page.locator("#lat-in").fill("33.733");
    await page.locator("#lon-in").fill("-101.86");
    await page.locator("#set-station").click();
    await page.waitForFunction(() => /Lubbock/.test(document.getElementById("station").textContent));
    const typed = await text(page, "#station");
    assert.equal(typed, "11 mi N of Lubbock");
    assert.equal(await text(page, "#timeline"), "7:37 pm");
    assert.match(await text(page, "#zone"), /^(EST|GMT-5)$/);
    // The device is in New York; Lubbock's longitude keeps Central time, which
    // the old mismatch rule (1.5 h tolerance) does not flag. No city note.
    assert.doesNotMatch(await text(page, "#zone-note"), /readouts on/);
    await shot(page, `${vp.name}-typed.png`);
    say(`typed 33.733, -101.86 is "${typed}", back on the device clock`);

    // Returning by coordinates must not revive the earlier city selection.
    await page.locator("#station").click();
    await page.locator("#lat-in").fill(oldLat);
    await page.locator("#lon-in").fill(oldLon);
    await page.locator("#set-station").click();
    assert.equal(await text(page, "#timeline"), "7:37 pm", "typed return must keep device time");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("day4-observatory.station")).tz), undefined);

    assert.deepEqual(errors, [], errors.join("\n"));
    await context.close();

    // 7. The city file never arrives. The browser logs the failed request; nothing else may.
    await withoutList(browser, vp, "refused", (route) => route.abort("failed"), /^console: Failed to load resource/);
    say("city file refused: named by coordinates, search says so, coordinates still set the station");

    await withoutList(browser, vp, "unsupported zone", async (route) => {
      const response = await route.fetch();
      const file = JSON.parse(await response.text());
      const tokyo = file.zones.indexOf("Asia/Tokyo");
      assert(tokyo >= 0);
      file.zones[tokyo] = "Nowhere/X";
      await route.fulfill({ response, body: JSON.stringify(file) });
    }, /^$/);

    // 8. The city file arrives with one area index out of range: the whole file is refused.
    let tampered = false;
    await withoutList(browser, vp, "tampered", async (route) => {
      const response = await route.fetch();
      const file = JSON.parse(await response.text());
      const fields = file.cities[5].split("|");
      assert.equal(fields.length, 5);
      fields[2] = String(file.areas.length);
      file.cities[5] = fields.join("|");
      tampered = true;
      await route.fulfill({ response, body: JSON.stringify(file) });
    }, /^$/);
    assert.equal(tampered, true, "the tampered file was the one served");
    say("city file tampered with: refused whole, no partial list, no error");
  }
  console.log("citysearch: all checks passed");
} finally {
  await browser.close();
}
