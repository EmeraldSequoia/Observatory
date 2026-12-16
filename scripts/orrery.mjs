// DEC-069. Check calendar stepping and the rendered diagram.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[844, 390], [320, 568], [390, 844], [820, 1180], [640, 320], [568, 320]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      await page.addInitScript(() => {
        const stroke = CanvasRenderingContext2D.prototype.stroke;
        CanvasRenderingContext2D.prototype.stroke = function (...args) {
          if (this.canvas.id === "orbit-chart") this.canvas.dataset.ring = this.strokeStyle;
          return stroke.apply(this, args);
        };
        const write = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (...args) {
          if (this.canvas.id === "orbit-chart") {
            const px = Number(this.font.match(/([0-9.]+)px/)[1]);
            this.canvas.dataset.numberPx = String(px * this.getTransform().a);
          }
          return write.apply(this, args);
        };
      });
      await page.goto(url.href, { waitUntil: "networkidle" });
      const el = selector => page.locator(selector);
      await el("#observing-toggle").click();
      await el("#orbit-open").press("Enter");
      const dialog = el("#orbit-dialog");
      await dialog.waitFor();
      assert.equal(await el("#orbit-list li").count(), 8);
      assert.match(await el("#orbit-list").textContent(), /Earth · 270.1° · 1.02 AU/);
      assert.equal(await el("#orbit-chart").evaluate(c => getComputedStyle(c).touchAction), "manipulation");
      assert(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth));
      const pixels = () => el("#orbit-chart").evaluate(c => c.toDataURL());
      await page.evaluate(() => document.fonts.ready);
      const chart = await el("#orbit-chart").boundingBox();
      const forward = await el("#orbit-forward").boundingBox();
      const bounds = await dialog.boundingBox();
      assert(chart.y >= bounds.y && Math.max(chart.y + chart.height, forward.y + forward.height)
        <= bounds.y + bounds.height, width + ": show the entire diagram and month controls together");
      const font = await el("#orbit-chart").evaluate(c => Number(c.dataset.numberPx) * c.clientWidth / c.width);
      assert(font >= 12, width + ": orbital digits too small at " + font + "px");
      if (engine === chromium) await dialog.screenshot({ path: "web/.shots/orbits-" + width + ".png" });
      const contrast = await dialog.evaluate(d => {
        const ring = d.querySelector("canvas").dataset.ring;
        const luminance = rgb => rgb.map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
          .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
        return (luminance(ring.slice(1).match(/../g).map(hex => parseInt(hex, 16))) + 0.05)
          / (luminance(getComputedStyle(d).backgroundColor.match(/\d+/g).map(Number)) + 0.05);
      });
      assert(contrast >= 3, "daylight ring contrast " + contrast);
      const start = await pixels();
      const time = await el("#orbit-when").textContent();
      await el("#orbit-forward").tap();
      assert.match(await el("#orbit-when").innerText(), /Jul 21/);
      const status = el("#orbit-dialog [role=status]");
      assert.equal(await status.count(), 1, "missing month announcement");
      assert.equal(await status.textContent(), await el("#orbit-when").textContent());
      assert(start !== await pixels(), "calendar step left the diagram unchanged");
      await el("#orbit-back").press("Enter");
      assert.equal(await el("#orbit-when").textContent(), time);
      assert.equal(await status.textContent(), time);
      assert(start === await pixels(), "round trip changed the diagram");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.activeElement.id), "orbit-open");
      console.log(engine.name(), width, "orrery passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
