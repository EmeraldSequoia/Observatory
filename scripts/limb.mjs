// DEC-066: check the actual local-to-screen transform at the terminator.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180]]) {
      const page = await browser.newPage({ viewport: { width, height }, timezoneId: "UTC", reducedMotion: "reduce" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T18:00:00Z"));
      await page.addInitScript(() => {
        localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: -40, lon: 0 }));
        const ellipse = CanvasRenderingContext2D.prototype.ellipse;
        CanvasRenderingContext2D.prototype.ellipse = function(...args) {
          if (this.canvas.id === "sky" && args[5] === Math.PI / 2 && args[6] === -Math.PI / 2) {
            const { a, b } = this.getTransform();
            window.limb = Math.atan2(b, a) * 180 / Math.PI;
          }
          return ellipse.apply(this, args);
        };
      });
      await page.goto(url.href, { waitUntil: "networkidle" });
      await page.locator("#observing-toggle").click();
      for (const top of ["noon", "midnight"]) {
        if (top === "midnight") {
          await page.evaluate(() => { window.limb = null; });
          await page.locator("#midnight").check();
        }
        await page.waitForFunction(() => typeof window.limb === "number");
        const angle = await page.evaluate(() => window.limb);
        assert(Math.abs(angle - 153.708) < 0.1, top + " rotated the local Moon to " + angle);
        assert.match(await page.locator("#sky-transcript").textContent(), /bright side faces lower left/);
      }
      console.log(engine.name(), width, "southern Moon upright at both orientations");
      await page.close();
    }
  } finally { await browser.close(); }
}
