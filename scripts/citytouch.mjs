// DEC-060: a native WebKit tap must select a result even with the input focused.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180]]) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
      await page.goto(url.href, { waitUntil: "networkidle" });
      await page.tap("#station");
      await page.fill("#city-in", "tokyo");
      const option = page.locator("#city-opt-0");
      await option.waitFor();
      // Tap the visible part without auto-scrolling a partially visible row.
      const box = await option.boundingBox();
      assert(box && box.y >= 0 && box.y < height - 8, "Tokyo outside viewport");
      const x = box.x + box.width / 2;
      const y = (box.y + Math.min(height, box.y + box.height)) / 2;
      assert(await option.evaluate((row, [x, y]) => row.contains(document.elementFromPoint(x, y)), [x, y]));
      await page.touchscreen.tap(x, y);
      await page.waitForFunction(() => document.getElementById("station").textContent.trim() === "Tokyo",
        null, { timeout: 2500 }).catch(() => assert.fail(engine.name() + " tap did not select Tokyo"));
      assert.equal(await page.locator("#station").getAttribute("aria-expanded"), "false");
      console.log(engine.name(), width, "tap selected Tokyo");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
