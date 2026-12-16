/**
 * Day4 Observatory — the instrument, assembled.
 *
 * Three parts, and this file only joins them (DEC-037):
 *   - scene(): everything the page shows, computed and worded (app/scene.ts).
 *   - the shell: DOM binding and input (app/shell.ts).
 *   - the painters: pure functions of a Scene slice (ui/*).
 * State here is exactly what the viewer can change: the station, the travel
 * offset, the lit ring, the mode, and whether the first-visit hint has done
 * its job. Nothing else is remembered.
 */
import { readView, shareFragment } from "./app/share";
import { midnightUp } from "./app/playback";
import { scene, type Scene } from "./app/scene";
import { bind, type Shell, type Stage } from "./app/shell";
import { loadStation, saveStation, type Station } from "./app/location";
import { cityIndex, cityLabel, placeName, type City, type CityIndex } from "./app/cities";
import { loadCities } from "./app/citydata";
import { useZone, zoneShortName } from "./engine/civil";
import { loadMode, saveMode, type Mode } from "./app/mode";
import { hintSeen, markHintSeen } from "./app/hint";
import { chartLoader, type Chart } from "./app/charts";
import { clockAt, needsTick, returnToPresent, scrubClock, setClock, stepClock } from "./app/freeze";
import {
  ErrorBuffer,
  composeReport,
  fromRejection,
  fromUncaught,
  readBuild,
} from "./app/erroreport";
import { drawChart } from "./ui/chart";
import { jumpNoteStale, jumpTime, noJumpWords, stepTime, type JumpBody, type JumpContext, type JumpKind, type StepUnit } from "./app/timecontrol";
import { parseEntry, toEntryValue } from "./app/timeentry";
import { drawDial } from "./ui/dial";
import { drawEarth } from "./ui/earth";
import { drawFiducial } from "./ui/fiducial";
import { drawFirmament } from "./ui/firmament";
import { drawGrain } from "./ui/grain";
import { drawGround } from "./ui/ground";
import { drawMoon } from "./ui/moon";
import { drawAxis, drawPassionHours, drawWell } from "./ui/passion";
import { drawRete } from "./ui/planetarcs";
import { drawSun } from "./ui/sun";

/* ————— what the viewer can change ————— */
// A link pasted over an already-open app may only change the fragment.
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#sky=")) location.reload();
});
const shared = readView(location.hash);
const invalidLink = !shared && location.hash.startsWith("#sky=");
if (location.hash.startsWith("#sky=")) {
  try { history.replaceState(null, "", location.pathname + location.search); } catch { /* Restricted history. */ }
}
let station: Station = shared?.station ?? loadStation();
// Every local reading is on the station's clock: a picked city's, or the device's (DEC-060).
useZone(station.tz);

/* ————— the city list (DEC-060) —————
   Shipped with the app as its own data file and fetched once at boot, after
   the first paint, so a search never touches the network and never waits.
   Until it is in, the station is named by its coordinates. */
let cities: CityIndex | null = null;
/** The last search's cities, which a pick refers to by index. */
let cityResults: readonly City[] = [];
/** What the station is called: a picked city's own name, or the nearest city's. */
let stationName: string | undefined;
function nameStation(): void {
  stationName = station.city !== undefined
    ? station.city.split(",")[0]?.trim()
    : cities === null ? undefined : placeName(cities, station.lat, station.lon).text;
}
/** A new station: remembered, its clock in use, its name worked out. */
let stationRevision = 0;
function moveStation(next: Station): void {
  stationRevision++;
  station = next;
  if (!shared) saveStation(station);
  useZone(station.tz);
  nameStation();
  shell.showStation(station);
  shell.stationStatus("");
  tick();
}
/** Time-travel offset: displayed time = real now + offset. 0 = live. */
let offsetMillis = 0;
let midnight = false;
try {
  midnight = midnightUp(localStorage.getItem("day4.top"));
} catch { /* Storage is optional. */ }
/** Freeze-time (DEC-051): the instant the clock is held at, or null while live.
 * A pinned instant rather than an offset, because a freeze at 23:00 must still
 * read 23:00 an hour later. It is deliberately NOT remembered across visits —
 * unlike the station or the mode, a stale freeze would open on a stopped sky
 * with nothing explaining why. */
let frozenAt: number | null = shared?.at ?? null;
/** What the showing "does not rise" note was true of, or null when none shows.
 * A note outlives neither its station nor its displayed instant (DEC-038). */
let notedFor: JumpContext | null = null;
const jumpContext = (): JumpContext => ({ lat: station.lat, lon: station.lon, offsetMillis, frozenAt });

const LIT_KEY = "day4.lit";
/** The one ring lit on the rete, remembered across visits; Saturn to begin. */
let lit: string | null = (() => {
  try {
    const v = localStorage.getItem(LIT_KEY);
    return v === null ? "Saturn" : v === "" ? null : v;
  } catch {
    return "Saturn";
  }
})();

/** The first-visit hint (DEC-055) has done its job once a planet has been
 * lit or released on any visit — by ring, by key or by row. */
let hinted = hintSeen();

/** Which view is showing: Day 4 on a first visit, then whatever was chosen
 * last. The station and the travel offset are shared by every view. */
let mode: Mode = shared?.mode ?? loadMode();
if (shared) {
  midnight = shared.midnight;
  if (mode !== "constellations") lit = shared.target;
}

/** The constellation chosen in the Constellations view; the first one up
 * when the view is first opened. Its chart is fetched only then. */
let chart: string | null = null;
const charts = chartLoader("charts/");
let chartData: Chart | null = null;
let chartDataFor: string | null = null;

/* ————— error reporting (DEC-041) —————
 * Captured in memory, bounded, and never transmitted: the module has no fetch
 * and this file sends nothing either. The whole of it is "the visitor is told
 * it broke, and offered a copy they choose to send". Registered before the
 * first tick, so a failure during boot is caught rather than lost.
 *
 * `shell` is read through a holder rather than closed over directly. It is
 * declared below this block, and the `error` and `unhandledrejection` handlers
 * are live from this line — so anything thrown while `bind()` is still running
 * arrives here with `shell` not yet assigned. Closing over the binding directly
 * is a temporal dead zone waiting for the first boot-time exception, and it
 * would throw a *second* error from inside the handler, hiding the first.
 * `shellRef()` therefore tolerates an unassigned shell and says so. */
const troubles = new ErrorBuffer();
let shellRef: Shell | null = null;
const troubleEnv = () => ({
  build: readBuild(document),
  userAgent: window.navigator.userAgent,
  // Local time, not a locale or a zone name: the owner needs to know when, not
  // where the visitor is.
  when: new Date().toLocaleString("en-CA", { hour12: false }),
});
/** Show the affordance the moment something failed, not only on the next tick:
 * an error thrown inside a tick would otherwise be reported by the tick that
 * never completed. */
const noteTrouble = (): void => {
  // Null until `bind()` returns. A failure during boot is still CAPTURED and
  // still counted; it simply has no strip to raise yet, and the count is
  // non-zero by the time one exists.
  shellRef?.showTrouble(troubles.size);
};

window.addEventListener("error", (event: ErrorEvent) => {
  troubles.add(
    fromUncaught(event.message, event.filename, event.lineno, event.colno, event.error, Date.now()),
  );
  noteTrouble();
});
window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
  troubles.add(fromRejection(event.reason, Date.now()));
  noteTrouble();
});

/* ————— the shell ————— */
let showOrbits = false;
const shell = bind(document, {
  onOrientation: (value) => {
    midnight = value;
    try {
      if (!shared) localStorage.setItem("day4.top", value ? "midnight" : "noon");
    } catch { /* Keep the choice for this visit. */ }
    tick();
  },
  onOrbits: (open) => { showOrbits = open; tick(); },
  onStep: (unit: StepUnit, dir: 1 | -1) => {
    const state = clockAt(Date.now(), offsetMillis, frozenAt);
    const target = stepTime(state.displayedUnixMillis, unit, dir);
    if (!toEntryValue(target)) return false;
    const next = stepClock(
      state,
      // Step the DISPLAYED instant, so the sky moves from where it is and a
      // calendar unit keeps the wall-clock hour across a DST boundary.
      target,
      () => target,
    );
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
    return true;
  },
  onJump: (body: JumpBody, kind: JumpKind) => {
    // The next event of its kind after the dial's instant (DEC-057, amended
    // 2026-12-04). Live, the jump becomes travel; held, it moves the pin, as
    // a step does (DEC-051).
    const state = clockAt(Date.now(), offsetMillis, frozenAt);
    const target = jumpTime(state.displayedUnixMillis, body, kind, station.lat, station.lon);
    if (target === null) {
      shell.jumpNote(body, noJumpWords(body, kind));
      notedFor = jumpContext();
      return;
    }
    const next = stepClock(state, target, () => target);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  onNow: () => {
    // "Return to the present" includes releasing a held clock. Clearing the offset
    // alone left NOW armed and inert while frozen — the offset is unused then — so
    // the button promised a present it could not reach.
    const next = returnToPresent();
    const wasFrozen = frozenAt !== null;
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    if (wasFrozen) shell.showFrozen(false);
    tick();
  },
  onFreeze: () => {
    // Freeze at whatever is on the dial right now, so the button holds the
    // instant the viewer is already looking at; release returns to live.
    frozenAt = frozenAt === null ? clockAt(Date.now(), offsetMillis, null).displayedUnixMillis : null;
    if (frozenAt === null) offsetMillis = 0;
    shell.showFrozen(frozenAt !== null);
    tick();
  },
  onTimeEntry: (value: string) => {
    // What the field holds is not trusted to be a time: cleared, or a year
    // still being typed, it is no instant, and the dial stays where it is.
    const target = parseEntry(value);
    if (target === null) return;
    const next = setClock(clockAt(Date.now(), offsetMillis, frozenAt), target);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  share: (area) => shareFragment({
    mode, midnight, target: mode === "constellations" ? chart : lit,
    at: clockAt(Date.now(), offsetMillis, frozenAt).displayedUnixMillis,
    ...(area ? { station } : {}),
  }),
  sharedArea: shared ? (shared.station ? "approximate" : "own") : invalidLink ? "invalid" : null,
  onReport: () => {
    shell.showReport(composeReport(troubles.all(), troubleEnv()));
  },
  onDismissTrouble: () => {
    // The visitor declined to report. Clear the buffer as well as the notice, so
    // a *later* failure raises a fresh strip rather than counting this one again.
    troubles.clear();
    shell.showTrouble(0);
  },
  onStation: (next: Station) => {
    moveStation(next);
  },
  searchCities: (query: string) => {
    if (cities === null) return null;
    cityResults = cities.search(query, 6);
    const now = Date.now();
    return cityResults.map((c, id) => ({
      id,
      name: c.name,
      detail: `${[c.region, c.country].filter((p) => p !== "").join(", ")} · ${zoneShortName(now, c.tz)}`,
    }));
  },
  onCity: (id: number) => {
    const c = cityResults[id];
    if (c === undefined) return;
    // A picked city brings its own clock: the readouts move to its zone.
    moveStation({ lat: c.lat, lon: c.lon, tz: c.tz, city: cityLabel(c) });
  },
  onLocate: () => {
    if (!("geolocation" in navigator)) {
      shell.stationStatus("geolocation unavailable — enter coordinates");
      return;
    }
    shell.setLocating(true);
    shell.stationStatus("locating…");
    const revision = ++stationRevision;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (revision !== stationRevision) return;
        // A located spot keeps the device's clock: it is where the device is.
        moveStation({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        if (revision !== stationRevision) return;
        shell.setLocating(false);
        shell.stationStatus("location unavailable — enter coordinates");
      },
      { timeout: 15000 },
    );
  },
  onLit: (name: string | null) => {
    lit = name;
    try {
      if (!shared) localStorage.setItem(LIT_KEY, name ?? "");
    } catch {
      /* private mode: the choice simply does not persist */
    }
    if (!hinted) {
      // The first choice, however it was made, retires the hint for good.
      hinted = true;
      if (!shared) markHintSeen();
      shell.showHint(false);
    }
    tick();
  },
  onScrub: (deltaHours: number) => {
    const next = scrubClock(clockAt(Date.now(), offsetMillis, frozenAt), offsetMillis, deltaHours);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  onResize: () => {
    stage = shell.fit();
    firmamentKey = "";
    tick();
  },
  onMode: (next: Mode) => {
    mode = next;
    if (!shared) saveMode(mode);
    shell.showMode(mode);
    // Day 4's stage may have just come back into the layout: refit before painting.
    stage = shell.fit();
    if (mode === "constellations" && chart === null) {
      // Open on something: the first constellation that is up right now.
      const up = currentScene().tonight.programme[1]?.rows[0];
      if (up !== undefined) chooseChart(up.name);
    }
    tick();
  },
  onChart: (name: string) => {
    chooseChart(name);
    tick();
  },
}, midnight);

/** Choose a constellation and fetch its chart if it is not already here. */
function chooseChart(name: string): void {
  chart = name;
  if (chartDataFor === name) return;
  chartData = null;
  chartDataFor = null;
  shell.chartStatus("loading chart…");
  void charts.load(name).then((data) => {
    if (chart !== name) return; // the viewer has moved on
    chartData = data;
    chartDataFor = name;
    shell.chartStatus(data === null ? "no chart for this one" : "");
    tick();
  });
}

shell.showMode(mode);
shellRef = shell;
// A failure between registering the handlers and finishing boot was captured
// while there was still no shell to raise a notice on. Now there is one, so
// show what the app is already carrying. This cannot rescue a failure *inside*
// `bind` itself — that leaves no shell at all, and nothing can be shown on a
// page that did not finish building — but it covers the window on either side.
noteTrouble();
let stage: Stage = shell.fit();
let firmamentKey = "";

/* ————— the painters, in paint order ————— */
function paint(s: Scene): void {
  const { dial: ctx, firmament: fctx, W, R, dpr, viewport } = stage;

  // The firmament redraws only when the light meaningfully changes.
  const key = `${s.light.key}|${viewport.width}x${viewport.height}`;
  if (fctx !== null && key !== firmamentKey) {
    drawFirmament(fctx, viewport.width, viewport.height, s.light);
    firmamentKey = key;
  }
  // No dial to paint while another view is showing and the stage has never been sized.
  if (ctx === null || W === 0) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, W);
  drawGrain(ctx, W, W);
  ctx.translate(W / 2, W / 2);

  drawGround(ctx, R, dpr, s.light);
  const dialRotation = midnight ? Math.PI : 0;
  ctx.rotate(dialRotation);
  drawDial(ctx, R, dpr, s.band, midnight);
  drawPassionHours(ctx, R, dpr, s.band, dialRotation);
  ctx.rotate(-dialRotation);
  drawWell(ctx, R);
  drawAxis(ctx, R, dpr, s.light);
  drawEarth(ctx, R, dpr, s.earth, dialRotation);
  ctx.rotate(dialRotation);
  drawRete(ctx, R, dpr, s.rete);
  drawMoon(ctx, R, dpr, s.moon, dialRotation);
  drawSun(ctx, R, dpr, s.sun);
  drawFiducial(ctx, R, dpr, s.marks);
}

/** The constellation chart, when one is chosen and loaded. */
function paintChart(): void {
  const { chart: cctx, chartW, dpr } = stage;
  if (cctx === null || chartW === 0) return;
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.clearRect(0, 0, chartW, chartW);
  if (chartData !== null && chartDataFor === chart) drawChart(cctx, chartW, dpr, chartData);
}

/** The Scene for the displayed instant; memoised inside, so cheap to ask twice. */
function currentScene(): Scene {
  const clock = clockAt(Date.now(), offsetMillis, frozenAt);
  return scene({
    showOrbits,
    displayedUnixMillis: clock.displayedUnixMillis,
    nowUnixMillis: clock.nowUnixMillis,
    station,
    ...(stationName === undefined ? {} : { stationName }),
    lit,
    chart,
  });
}

/* ————— one tick: compute, paint, bind ————— */
function tick(): void {
  if (jumpNoteStale(notedFor, jumpContext())) {
    shell.clearJumpNotes();
    notedFor = null;
  }
  const s = currentScene();
  paint(s);
  paintChart();
  shell.paint(s);
}

/* ————— boot ————— */
shell.showStation(station);
shell.showHint(!hinted);
shell.showFrozen(frozenAt !== null);
nameStation();
if (mode === "constellations") {
  const first = shared?.target ?? currentScene().tonight.programme[1]?.rows[0]?.name;
  if (first) chooseChart(first);
}
tick();
void loadCities().then((list) => {
  // No list: the file did not arrive (the app was opened, then the network
  // went) or did not pass its check. Coordinates still name the station and
  // still set it; nothing is broken.
  if (list === null) return;
  cities = cityIndex(list);
  nameStation();
  tick();
});
// The heavens move slowly; for those who ask for reduced motion, the
// instrument follows them once a minute instead of every second.
const cadence = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 60000 : 1000;
// A frozen clock does not advance (DEC-051), so the interval has nothing to do
// and the tick is skipped rather than repainting an identical dial.
setInterval(() => {
  if (needsTick(clockAt(Date.now(), offsetMillis, frozenAt))) tick();
}, cadence);
// Canvas text is set in whatever face is loaded at the moment it is drawn, and
// a canvas does not re-flow when the web font arrives later. A held clock
// (DEC-051) or the reduced-motion cadence would leave the dial's numerals and
// the chart's names in the fallback face for up to a minute, or for good; so
// paint once more whenever a font finishes loading.
try {
  document.fonts.addEventListener("loadingdone", () => tick());
} catch {
  /* no FontFaceSet: the next tick will do */
}
