// DEC-070. Keep the controls and sky together in landscape.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180], [844, 390], [721, 960], [768, 1024], [960, 640], [1023, 768], [1024, 768], [1180, 820], [1366, 768]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      await page.goto(url.href, { waitUntil: "networkidle" });
      const el = selector => page.locator(selector);
      await page.evaluate(() => document.fonts.ready);
      const sky = await el("#sky").boundingBox();
      const rail = await el(".rail").boundingBox();
      if (engine === chromium) await page.screenshot({ path: "web/.shots/layout-" + width + ".png" });
      assert(await el(".cell").evaluateAll(cells => cells.length === 6 &&
        cells.every(cell => cell.getBoundingClientRect().width >= 88)), "each arrow needs half a 88px cell");
      assert(sky.width >= 320, width + "px layout collapsed the dial to " + sky.width + "px");
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width >= 1024) {
        assert(sky.x + sky.width <= rail.x, "dial must sit beside time controls");
        assert(rail.y + rail.height <= height, "rail should be visible on arrival");
        await el("#observing-toggle").click();
        await el("#gauge-toggle").click();
        await el("#gauges").evaluate(e => e.scrollIntoView({ block: "end" }));
        const after = await el("#sky").boundingBox();
        assert(after.y >= 0 && after.y + after.height <= height, "dial scrolled out of view");
        // Scroll past the header, where a non-sticky stage would disappear.
        await el("#tonight-toggle").click();
        await page.evaluate(() => scrollTo(0, 600));
        await page.waitForFunction(() => scrollY >= 500);
        const pinned = await el("#stage").boundingBox();
        assert(Math.abs(pinned.y) <= 1, width + ": open folds lost the sticky dial at " + pinned.y);
        await el("#tonight-toggle").click();
      } else {
        assert(sky.y + sky.height <= rail.y, "portrait controls overlap dial");
      }
      const before = await el("#when").textContent();
      await page.getByRole("button", { name: "Forward one month", exact: true }).tap();
      assert.notEqual(await el("#when").textContent(), before);
      console.log(engine.name(), width, "layout passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
