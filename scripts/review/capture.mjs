import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// The phone carries every state; the tablet carries the three views only,
// because the provider refuses requests near 6 MB and the tablet's Day 4
// captures are the heaviest images (contract.py DEVICES must agree).
export const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844, states: ['loaded', 'month', 'tonight', 'planets', 'constellations'] },
  { name: 'tablet', width: 820, height: 1180, states: ['loaded', 'planets', 'constellations'] },
];
// Day 4's three states, then the two other views (DEC-038): the Planets
// ledger with its second row chosen (lighting the ring on the shared dial,
// as Day 4's second-row state did), and the Constellations chart as opened.
export const STATES = ['loaded', 'month', 'tonight', 'planets', 'constellations'];
export const FIXED_TIME = '2026-09-02T23:00:00.000Z';
// The phone's tonight frame must hold at least this many whole ledger rows.
export const LEDGER_ROWS_IN_FRAME = 3;

export async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

export async function capture(url, output) {
  const target = new URL(url);
  assert(['localhost', '127.0.0.1'].includes(target.hostname), 'Capture requires localhost');
  assert.equal(target.protocol, 'http:');
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const manifest = { version: 1, time: FIXED_TIME, timezone: 'America/New_York',
    station: { lat: 40, lon: -74 }, scale: 'css', screenshots: [] };
  try {
    for (const viewport of VIEWPORTS) {
      for (const state of viewport.states) {
        // Every state starts from first-visit storage, not the previous screenshot.
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: 1, locale: 'en-US', timezoneId: manifest.timezone,
          reducedMotion: 'reduce', serviceWorkers: 'block',
        });
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on('pageerror', () => errors.push('Uncaught browser error'));
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push('Browser console error');
        });
        page.on('response', (response) => {
          if (response.status() >= 400) errors.push(`HTTP ${response.status()}`);
        });
        await page.clock.setFixedTime(new Date(FIXED_TIME));
        await page.addInitScript(() => {
          localStorage.clear();
          localStorage.setItem('day4-observatory.station', JSON.stringify({ lat: 40, lon: -74 }));
          window.__reviewCanvasText = [];
          for (const method of ['fillText', 'strokeText']) {
            const original = CanvasRenderingContext2D.prototype[method];
            CanvasRenderingContext2D.prototype[method] = function (text, ...args) {
              const entry = `${this.canvas.id}: ${String(text)}`;
              if (window.__reviewCanvasText.length < 200 && !window.__reviewCanvasText.includes(entry)) {
                window.__reviewCanvasText.push(entry);
              }
              return original.call(this, text, ...args);
            };
          }
        });
        const response = await page.goto(target.href, { waitUntil: 'networkidle' });
        assert(response?.ok(), 'Preview page did not load');
        await page.locator('#tonight-list .lrow').nth(1).waitFor({ state: 'visible' });
        await settle(page);
        const beforeCanvas = await page.locator('canvas').evaluateAll((nodes) => nodes.map((node) => node.toDataURL()));
        if (state === 'loaded') {
          assert.match(await page.locator('#sky-transcript').textContent(), /bright side faces/,
            'The captured Moon needs a spoken orientation (DEC-066)');
        }
        if (state === 'month') {
          await page.getByRole('button', { name: 'Forward one month', exact: true }).click();
          await page.waitForFunction(() => document.querySelector('#when')?.textContent?.includes('Oct '));
          await page.locator('#station').click();
          await page.locator('#site-name').fill('Club field');
          await page.locator('#save-site').click();
          await page.locator('#site-list .recall').waitFor({ state: 'visible' });
          await page.locator('#observing-toggle').click();
          await page.locator('#midnight').check();
          await page.locator('#gauge-toggle').click();
          await page.locator('#gauge-body').selectOption({ label: 'Moon' });
          await page.locator('#twilight').waitFor({ state: 'visible' });
        } else if (state === 'tonight') {
          await page.locator('#tonight-toggle').click();
          await page.waitForFunction(() => document.querySelector('#tonight-toggle')?.getAttribute('aria-expanded') === 'true');
          await page.locator('#tonight-all').waitFor({ state: 'visible' });
        } else if (state === 'second-row') {
          const row = page.locator('#tonight-list .lrow').nth(1);
          const planet = await row.getAttribute('data-planet');
          assert(planet, 'Second row is not a selectable planet in this fixture');
          await row.click();
          assert.equal(await page.evaluate(() => localStorage.getItem('day4.lit')), planet);
        } else if (state === 'planets') {
          await page.getByRole('tab', { name: 'Planets', exact: true }).click();
          await page.locator('#view-planets').waitFor({ state: 'visible' });
          // Choose the second planet row so the chosen state is in the picture.
          const row = page.locator('#planets-list button[data-planet]').nth(1);
          const planet = await row.getAttribute('data-planet');
          assert.equal(planet, 'Venus', 'Capture the Venus reference frame for WI-033');
          await row.click();
          assert.equal(await page.evaluate(() => localStorage.getItem('day4.lit')), planet);
          await page.waitForFunction(() => document.querySelector('#planets-list button[aria-pressed="true"] + *:not([hidden])') !== null);
          // WI-033: when the open row ships a reference photo it must actually
          // be loaded and honestly captioned before the judgement is taken.
          // Heads without photos (pre-WI-033) skip this by the img === null clause.
          await page.waitForFunction(() => {
            const img = document.querySelector('#planets-list .pdetail:not([hidden]) img.pimg');
            return img === null || (img.hasAttribute('src') && img.complete && img.naturalWidth > 0);
          });
          assert(await page.evaluate(() => {
            const open = document.querySelector('#planets-list .pdetail:not([hidden])');
            const notice = open?.querySelector('.pnotice');
            const credit = open?.querySelector('a.pcredit');
            return notice === null || (notice.textContent.includes('not live') && credit !== null
              && (credit.rel || '').includes('noopener') && credit.target === '_blank');
          }), 'Reference photo caption or NASA credit missing or dishonest');
        } else if (state === 'constellations') {
          await page.getByRole('tab', { name: 'Constellations', exact: true }).click();
          await page.locator('#view-constellations').waitFor({ state: 'visible' });
          // The view opens on a constellation that is up; wait for its chart to load.
          await page.waitForFunction(() => document.getElementById('chart-load')?.textContent === '');
          await page.locator('[data-constellation][aria-pressed="true"]').waitFor({ state: 'visible' });
        }
        await settle(page);
        if (state === 'month' || state === 'second-row' || state === 'planets' || state === 'constellations') {
          const afterCanvas = await page.locator('canvas').evaluateAll((nodes) => nodes.map((node) => node.toDataURL()));
          assert.notDeepEqual(afterCanvas, beforeCanvas, `${state} did not change the rendered canvases`);
        }
        // Clicking scrolls controls into view, so every state is framed from the top
        // of the page, with two exceptions. On the phone the header, dial and time
        // rail fill the 844 px viewport and the whole TONIGHT section starts below
        // it, so a top-of-page frame of the tonight state repeats phone-loaded.png
        // and shows none of the ledger it opened. That one frame starts at the
        // section instead: its heading and ring key, then the expanded rows.
        const ledgerFrame = viewport.name === 'phone' && state === 'tonight';
        await page.evaluate((atLedger) => {
          const section = atLedger ? document.getElementById('tonight-all').closest('section') : null;
          const top = section ? section.getBoundingClientRect().top + window.scrollY : 0;
          window.scrollTo({ left: 0, top: Math.round(top), behavior: 'instant' });
        }, ledgerFrame);
        await settle(page);
        // Frame the Moon gauges in the open observing controls (DEC-067).
        if (state === 'month') {
          assert(await page.locator('#gauge-body').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16),
            'gauge picker must keep its 16px focus size');
          await page.locator('#gauges').evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await settle(page);
        }
        if (state === 'planets' && viewport.name === 'tablet') {
          await page.locator('#share summary').click();
          await page.locator('#guide-toggle').click();
          await page.locator('#field-guide').evaluate((el) => el.scrollIntoView({ block: 'end' }));
          await settle(page);
        }
        // The tablet has room for the dial and an open city search together.
        if (state === 'loaded' && viewport.name === 'tablet') {
          await page.locator('#station').click();
          await page.locator('#city-in').fill('tokyo');
          await page.locator('#city-opt-0 .d').waitFor();
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await settle(page);
          const dial = await page.locator('#sky').boundingBox();
          assert(dial && dial.width >= 320, 'tablet dial must retain its 320px floor during city search');
          const result = await page.locator('#city-opt-0').boundingBox();
          assert(result && result.y >= 0 && result.y + result.height <= viewport.height,
            'first city result must be fully visible in the tablet frame');
          // Check the open editor before the modal makes the page inert.
          await page.locator('#station').click();
          await page.locator('#stationbar').waitFor({ state: 'hidden' });
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await settle(page);
          const rail = await page.locator('.rail-acts').boundingBox();
          const lastStep = await page.locator('.cell').last().boundingBox();
          assert(rail.y >= lastStep.y + lastStep.height - 1, 'Tablet clock actions crowd the step labels');
          await page.locator('#sky').click();
          await page.locator('#earth-dialog').waitFor({ state: 'visible' });
          await page.locator('#earth-dialog img').evaluate(img => img.decode());
          assert(await page.locator('#earth-map').evaluate(el => getComputedStyle(el).touchAction === 'manipulation'),
            'the map should allow scrolling and pinch zoom');
          await page.locator('#earth-close').click();
          await page.locator('#observing-toggle').click();
          await page.locator('#orbit-open').click();
          await page.locator('#orbit-list li').nth(7).waitFor();
          await settle(page);
          const chart = await page.locator('#orbit-chart').boundingBox();
          const last = await page.locator('#orbit-list li').nth(7).boundingBox();
          assert(chart && chart.y >= 0 && last && last.y + last.height <= viewport.height,
            'open orrery must fit the chart and all eight readings');
          // Keep checking the dialogs, then frame the two rows at rest (DEC-070).
          const orbitTime = page.locator('#orbit-when');
          const beforeStep = await orbitTime.textContent();
          await page.locator('#orbit-forward').click();
          assert.notEqual(await orbitTime.textContent(), beforeStep);
          assert.equal(await page.locator('#orbit-notice').textContent(), await orbitTime.textContent());
          await page.locator('#orbit-back').click();
          assert.equal(await orbitTime.textContent(), beforeStep);
          await page.locator('#orbit-close').click();
          await page.locator('#observing-toggle').click();
          await page.locator('#observing').waitFor({ state: 'hidden' });
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await settle(page);
          assert(await page.evaluate(() => Math.max(document.body.scrollHeight,
            document.documentElement.scrollHeight) <= innerHeight), 'resting tablet must fit');
          const actions = await page.locator('.rail-acts').boundingBox();
          assert(actions && actions.y >= 0 && actions.y + actions.height <= viewport.height,
            'tablet evidence must show the complete clock actions');
        }
        if (ledgerFrame) {
          // At the fixed September instant the season date fits as a unit.
          const season = page.locator('.lrow .part:visible').filter({ hasText: 'season from Dec 22' }).first();
          const lines = await season.evaluate(el => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return new Set(Array.from(range.getClientRects(), r => Math.round(r.top))).size;
          });
          assert.equal(lines, 1, 'Jupiter season date must wrap with its separator');
          // A picture cannot fail by itself: the rows must really be in the frame.
          const rows = await page.locator('#tonight-all .lrow').evaluateAll((nodes) => nodes.filter((node) => {
            const box = node.getBoundingClientRect();
            return box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight;
          }).length);
          assert(rows >= LEDGER_ROWS_IN_FRAME, `${viewport.name}-${state}: the expanded TONIGHT ledger is not in the frame (${rows} whole rows)`);
        }
        const file = `${viewport.name}-${state}.png`;
        await page.screenshot({ path: resolve(output, file), scale: 'css', fullPage: false, animations: 'disabled' });
        manifest.screenshots.push({ file, viewport: { width: viewport.width, height: viewport.height },
          state, canvasText: await page.evaluate(() => window.__reviewCanvasText),
          scrollHeight: await page.evaluate(() => document.documentElement.scrollHeight),
          // Measured, not assumed: where the frame actually starts on the page.
          scrollY: await page.evaluate(() => Math.round(window.scrollY)), errors });
        await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
        await context.close();
        assert.deepEqual(errors, [], `${file}: browser errors`);
      }
    }
  } finally {
    await browser.close();
  }
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await capture(process.argv[2] ?? 'http://localhost:4173/', resolve(process.argv[3] ?? 'scripts/review/output'));
}
