// DEC-062 — run against the local production preview, including a physical pointer hold.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert.equal(url.protocol, "http:");
assert(["localhost", "127.0.0.1"].includes(url.hostname));
const out = "web/.shots/observing";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [width, height] of [[390, 844], [820, 1180], [320, 720]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true,
      timezoneId: "UTC", reducedMotion: "no-preference" });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: 0 })));
    await page.goto(url.href, { waitUntil: "networkidle" });
    const instant = () => page.locator("#when").innerText();
    await page.locator("#freeze").tap();
    await page.locator("#observing summary").tap();
    for (const id of ["sun-bearing", "moon-bearing"]) assert.match(await page.locator("#" + id).innerText(), /az [0-9]+°/);
    assert.match(await page.locator("#twilight").innerText(), /Dawn .*am .*Dusk .*pm/);
    for (const id of ["moon-rise", "moon-set", "moon-peak", "sun-peak"]) {
      const before = await instant();
      await page.locator("#" + id).tap();
      assert.notEqual(await instant(), before, id + " did not jump");
      assert.equal(await page.locator("#freeze").getAttribute("aria-pressed"), "true");
    }
    const before = await instant();
    await page.locator("#next-year").tap();
    assert.notEqual(await instant(), before);
    await page.locator("#prev-year").tap();
    assert.equal(await instant(), before);
    await page.locator("#play").tap();
    const start = await instant();
    await page.waitForFunction((v) => document.querySelector("#when").innerText !== v, start);
    await page.locator("#play").tap();
    const paused = await instant();
    await page.waitForTimeout(800);
    assert.equal(await instant(), paused);
    await page.locator("#reverse").tap();
    assert.notEqual(await instant(), paused);
    await page.locator("#now").tap();
    assert.equal(await page.locator("#reverse").getAttribute("aria-pressed"), "false");
    const arrow = page.getByRole("button", { name: "Forward one hour", exact: true });
    await arrow.hover();
    await page.mouse.down();
    await page.waitForFunction(() => document.querySelector("#when").innerText.includes("2:00:00 pm"));
    await page.mouse.up();
    const released = await instant();
    await page.waitForTimeout(500);
    assert.equal(await instant(), released);
    assert.match(released, /2:00:00 pm/, "release added a step");
    await page.locator("#now").tap();
    await page.locator("#midnight").check();
    await page.locator("#observing").scrollIntoViewIfNeeded();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: out + "/" + width + ".png", fullPage: true });
    await page.reload({ waitUntil: "networkidle" });
    assert(await page.locator("#midnight").isChecked(), "orientation did not persist");
    const sky = page.locator("#sky");
    await page.evaluate(() => scrollTo(0, 0));
    const box = await sky.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    let radius = 0;
    for (let f = 0.25; f < 0.5; f += 0.005) {
      await page.mouse.move(x, y + box.width * f);
      if (await sky.evaluate((el) => el.style.cursor === "grab")) {
        radius = box.width * (f + 0.015);
        break;
      }
    }
    assert(radius, "noon Sun must be draggable at the bottom with midnight up");
    await page.mouse.move(x, y + radius);
    await page.mouse.down();
    await page.mouse.move(x - radius, y, { steps: 12 });
    await page.mouse.up();
    assert.match(await instant(), /6:00:00 pm/);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, "observing controls passed");
  }
} finally {
  await browser.close();
}
