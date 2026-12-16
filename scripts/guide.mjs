// DEC-065. Exercise native fullscreen where the browser permits it.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[320, 700], [360, 780], [390, 844], [412, 915], [430, 932], [820, 1180], [844, 390]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true,
        timezoneId: "UTC", reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.goto(url.href, { waitUntil: "networkidle" });
      const el = selector => page.locator(selector);
      assert(await el("#guide-toggle").isHidden(), "the guide must not add a resting band");
      await el("#observing-toggle").click();
      await el("#freeze").click();
      const before = await el("#when").textContent();
      const button = el("#screen-toggle");
      const checkDial = async () => {
        const spill = await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const rect = selector => document.querySelector(selector).getBoundingClientRect();
          const dial = rect("#sky"), stage = rect("#stage");
          return Math.max(stage.left - dial.left, dial.right - stage.right, stage.top - dial.top,
            dial.bottom - stage.bottom, dial.bottom - rect("#view-day4 .plinth").top);
        });
        assert(spill <= 1, width + "px fullscreen dial exceeds its stage by " + spill + "px");
      };
      let entered = false;
      const supported = await page.evaluate(() => Boolean(document.fullscreenEnabled &&
        document.documentElement.requestFullscreen && document.exitFullscreen));
      assert.equal(await button.isVisible(), supported);
      if (supported) {
        const row = await el("#share summary").boundingBox();
        assert(row.height >= 44 && row.width >= 44 && (await button.boundingBox()).height >= 44);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await button.click();
        await page.waitForFunction(() => !!document.fullscreenElement || document.getElementById("screen-notice").textContent);
        if (await page.evaluate(() => !!document.fullscreenElement)) {
          entered = true;
          await checkDial();
          await el("#observing-toggle").click();
          await checkDial();
          assert(await button.isVisible(), "closing tools hid the fullscreen exit");
          assert(await el("#share").isHidden());
          await page.getByRole("button", { name: "Exit fullscreen" }).click();
          await page.waitForFunction(() => !document.fullscreenElement);
          await el("#observing-toggle").click();
          await page.getByRole("button", { name: "Enter fullscreen" }).waitFor();
          console.log(engine.name(), width, "native entry and exit");
        } else {
          assert.match(await el("#screen-notice").innerText(), /declined/);
          console.log(engine.name(), width, "browser declined native entry");
        }
        await page.evaluate(() => {
          window.originalFullscreen = document.documentElement.requestFullscreen;
          document.documentElement.requestFullscreen = async () => { throw new Error("denied"); };
        });
        await button.click();
        await page.waitForFunction(() => document.getElementById("screen-notice").textContent.includes("declined"));
        await page.evaluate(() => { document.documentElement.requestFullscreen = window.originalFullscreen; });
      } else console.log(engine.name(), width, "fullscreen unavailable, control hidden");
      assert.equal(await el("#when").textContent(), before);
      assert.equal(await el("#freeze").getAttribute("aria-pressed"), "true");
      await el("#play").click();
      if (entered) {
        await button.click();
        await page.waitForFunction(() => !!document.fullscreenElement);
        await checkDial();
        await page.getByRole("button", { name: "Exit fullscreen" }).click();
        await page.waitForFunction(() => !document.fullscreenElement);
        assert.equal(await el("#play").getAttribute("aria-pressed"), "true", "fullscreen stopped playback");
      }
      await el("#guide-toggle").focus();
      await page.keyboard.press("Enter");
      await el("#field-guide figure").first().waitFor();
      assert.equal(await el("#play").getAttribute("aria-pressed"), "true", "guide stopped playback");
      await el("#play").click();
      assert.equal(await el("#field-guide figure svg").count(), 3);
      assert.equal(await el("#field-guide figure figcaption").count(), 3);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("figcaption")].every(c => c.clientWidth >= c.scrollWidth)));
      await el("#guide-toggle").click();
      await el("#field-guide figure").first().waitFor({ state: "hidden" });
      await el("#observing-toggle").click();
      assert(await el("#guide-toggle").isHidden());
      for (const name of ["Planets", "Constellations"]) {
        await page.getByRole("tab", { name, exact: true }).click();
        assert(await el("#guide-toggle").isVisible());
        assert.equal(await button.isVisible(), supported);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
}
