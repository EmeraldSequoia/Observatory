// DEC-068. The dial and keyboard entry must open the same map.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
const hash = createHash("sha256").update(readFileSync("web/public/earth-june.png")).digest("hex");
assert(readFileSync("web/public/ATTRIBUTION.md", "utf8").includes(hash));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180], [844, 390]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      await page.goto(url.href, { waitUntil: "networkidle" });
      const el = selector => page.locator(selector);
      const station = await el("#station").innerText();
      await el("#sky").tap();
      await el("#earth-dialog").waitFor();
      await el("#earth-dialog img").evaluate(img => img.decode());
      await page.evaluate(() => document.fonts.ready);
      if (engine === chromium && width === 390)
        await page.screenshot({ path: "web/.shots/earth-phone.png" });
      const initial = await el("#earth-reading").textContent();
      assert.match(initial, /40.0°N 74.0°W/, "opening touch changed the inspection point");
      await el("#earth-map").evaluate(map => map.scrollIntoView({ block: "center", behavior: "instant" }));
      const map = el("#earth-map");
      assert.equal(await map.evaluate(e => getComputedStyle(e).touchAction), "manipulation",
        "the map must let a vertical swipe scroll the dialog");
      const box = await map.boundingBox();
      for (const [fraction, side] of [[2 / 3, /°E .*above/], [1 / 6, /°W .*below/]]) {
        await page.touchscreen.tap(box.x + box.width * fraction, box.y + box.height / 2);
        assert.match(await el("#earth-reading").innerText(), side, "east and west must match the map");
      }
      await map.tap();
      // Pixel rounding can move a tap one degree on the narrow map.
      assert(Math.abs(Number(await el("#earth-lat").inputValue())) <= 1, "tap missed equator");
      assert(Math.abs(Number(await el("#earth-lon").inputValue())) <= 1, "tap missed Greenwich");
      await el("#earth-lat").press("End");
      assert.match(await el("#earth-reading").innerText(), /90.0°N .*23.4° above/);
      await el("#earth-lat").press("Home");
      await el("#earth-lon").press("End");
      assert.match(await el("#earth-reading").innerText(), /180.0°E .*23.4° below/);
      await el("#earth-home").click();
      assert.equal(await el("#earth-reading").textContent(), initial);
      assert(await el("#earth-dialog").evaluate(e => e.scrollWidth <= e.clientWidth));
      await el("#earth-close").click();
      assert.equal(await el("#station").innerText(), station);
      await el("#observing-toggle").click();
      await el("#earth-open").press("Enter");
      await el("#earth-dialog").waitFor();
      await page.keyboard.press("Escape");
      await el("#earth-dialog").waitFor({ state: "hidden" });
      await el("#tab-planets").click();
      await el("#sky").tap();
      assert(await el("#earth-dialog").isHidden(), "Earth must open only in Stargazer");
      console.log(engine.name(), width, "Earth passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
