// DEC-064. Exercise both real clipboard API shape and a denied clipboard.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true,
        timezoneId: "America/New_York", reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.setDefaultTimeout(6000);
      await page.clock.setFixedTime(new Date("2026-12-04T00:37:00Z"));
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: { async writeText(text) {
          if (window.deny) throw new Error("denied");
          window.copied = text;
        } } });
        if (!sessionStorage.seeded) {
          sessionStorage.seeded = "1";
          localStorage.setItem("day4-observatory.station", JSON.stringify({
            lat: 35.67891, lon: 139.71234, tz: "Asia/Tokyo", city: "Private home",
          }));
        }
      });
      await page.goto(url.href + "?unrelated=secret", { waitUntil: "networkidle" });
      const el = selector => page.locator(selector);
      await page.getByRole("tab", { name: "Planets" }).click();
      await el("#share summary").click();
      await el("#share-copy").click();
      const plain = await page.evaluate(() => window.copied);
      assert(plain.startsWith(url.href + "#sky=1&"));
      assert(!/lat=|lon=|tz=|secret|Private/.test(plain), "default share leaked location or query");
      await el("#share-area").check();
      await page.evaluate(() => { window.deny = true; });
      await el("#share-copy").click();
      await el("#share-url").waitFor({ state: "visible" });
      const area = await el("#share-url").inputValue();
      assert.match(area, /lat=35\.7&lon=139\.7&tz=Asia%2FTokyo/);
      assert(!/67891|71234|Private|secret/.test(area));
      assert.equal(await el("#share-area").isChecked(), false);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.evaluate(() => localStorage.setItem("day4-observatory.station", '{"lat":40,"lon":-74}'));
      await page.goto(area);
      await el("#shared-banner").waitFor({ state: "visible" });
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(await el("#freeze").getAttribute("aria-pressed"), "true");
      assert.equal(await el("#view-planets").isVisible(), true);
      assert.equal(await el("#timeline").textContent(), "9:37 am");
      assert.equal(await page.evaluate(() => localStorage.getItem("day4-observatory.station")), '{"lat":40,"lon":-74}');
      await el("#exit-shared").click();
      await el("#shared-banner").waitFor({ state: "hidden" });
      assert.equal(await el("#freeze").getAttribute("aria-pressed"), "false");
      await page.goto(plain);
      await el("#shared-banner").waitFor({ state: "visible" });
      assert.equal(await el("#timeline").textContent(), "7:37 pm");
      assert.deepEqual(errors, []);
      console.log(engine.name(), width, "private and approximate sharing passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
