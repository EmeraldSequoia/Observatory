// DEC-063: saved places must restore the station and its clock together.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
const browser = await (process.argv[3] === "webkit" ? webkit : chromium).launch();
try {
  for (const [width, height] of [[390, 844], [820, 1180], [320, 720], [360, 800], [430, 932]]) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: true, hasTouch: true,
      timezoneId: "America/New_York", locale: "en-US", reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-04T00:37:00Z"));
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = success => {
        window.finishLocate = () => success({ coords: { latitude: 0, longitude: 0 } });
      };
    });
    await page.goto(url.href, { waitUntil: "networkidle" });
    const el = selector => page.locator(selector);
    const closed = () => el("#sites").waitFor({ state: "hidden" });
    const open = async () => {
      await closed();
      await el("#station").tap();
      await el("#sites").waitFor({ state: "visible" });
    };
    const saved = el("#site-list .recall");
    await open();
    await el("#city-in").fill("tokyo");
    await el("#city-opt-0").tap();
    await open();
    await el("#site-name").fill("Tokyo <b>club</b>");
    await el("#site-name").press("Enter");
    assert.equal(await saved.locator("b").count(), 0);
    assert.match(await saved.innerText(), /Asia\/Tokyo/);
    await el("#lat-in").fill("33.733");
    await el("#lon-in").fill("-101.86");
    await el("#set-station").tap();
    await open();
    await el("#site-name").fill("X".repeat(40));
    await el("#save-site").tap();
    await saved.nth(1).waitFor();
    assert.equal(await saved.count(), 2);
    assert(await el("#sites").evaluate(panel => panel.scrollWidth <= panel.clientWidth), "site panel overflows");
    assert(await el("#sites button").evaluateAll(nodes => nodes.every(n => n.offsetHeight >= 44 && n.offsetWidth >= 44)));
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await el("#timeline").innerText(), "7:37 pm");
    await open();
    assert.equal(await saved.count(), 2);
    await el("#locate").tap();
    await el("#site-name").fill("Waiting for location");
    await el("#site-name").press("Enter");
    assert.equal(await saved.count(), 2, "saved old coordinates during LOCATE");
    assert(await el("#save-site").isDisabled());
    await saved.first().tap();
    await closed();
    await page.evaluate(() => window.finishLocate());
    assert.equal(await el("#station").innerText(), "Tokyo", "late GPS replaced recalled station");
    assert.equal(await el("#timeline").innerText(), "9:37 am", "recall lost Tokyo time");
    assert.match(await el("#when").innerText(), /Fri Dec 4/);
    await open();
    const remove = el("#site-list button:not(.recall)").first();
    for (const accept of [false, true]) {
      page.once("dialog", d => accept ? d.accept() : d.dismiss());
      await remove.tap();
      await page.waitForFunction(n => document.querySelectorAll(".recall").length === n, accept ? 1 : 2);
    }
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await el("#station").innerText(), "Tokyo");
    await open();
    assert.equal(await saved.count(), 1);
    await saved.tap();
    await closed();
    assert.equal(await el("#timeline").innerText(), "7:37 pm");
    await page.evaluate(() => {
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function(key) {
        if (key === "day4.sites.v1") throw new Error("denied");
        return read.call(this, key);
      };
    });
    await open();
    assert(await el("#save-site").isDisabled());
    assert.match(await el("#site-notice").innerText(), /unavailable/);
    assert.deepEqual(errors, []);
    console.log(width, "saved sites and late GPS passed");
    await page.close();
  }
} finally {
  await browser.close();
}
