/**
 * THE SHELL — DOM binding for the page, and the only file that knows an
 * element id. index.html and this file are the two halves of one contract;
 * nothing else may query the document.
 *
 * Why (DEC-037): twenty ids were an unwritten agreement between the HTML and
 * a 700-line module. Now the agreement is the IDS table below, checked once
 * at boot (a missing element is reported and painted around, never thrown),
 * and everything the page shows arrives as a Scene already worded.
 *
 * The shell does three things and no more:
 *   1. bind(): find the elements once, wire input (steppers, NOW, HOLD,
 *      the date-and-time entry, station entry, the TONIGHT fold, the tappable
 *      ledger rows, the ring key, sun drag and the ring tap) to the handlers
 *      it is given.
 *   2. paint(scene): write every readout, row, class and attribute from the
 *      Scene. Idempotent; called once per tick.
 *   3. fit(): size the canvases to the stage and report the face radius.
 *
 * It holds no astronomy, no formatting, no caching.
 */
import type { Scene, SceneMovement, ScenePlanet, SceneRing, SceneRow } from "./scene";
import { GLANCE_ROWS } from "./scene-consts";
import { parseCoordinate, type Station } from "./location";
import { MODES, stepMode, type Mode } from "./mode";
import { earthMap, mapPoint } from "./earth-map";
import { drawOrrery } from "../ui/orrery";
import { drawMap } from "../ui/earth-map";
import { screenAction, toggleScreen } from "./fullscreen";
import { openSites, type SiteBook } from "./sites";
import { orientedPoint, playback, playbackUnit } from "./playback";
import { STEP_UNITS, type JumpBody, type JumpKind, type StepUnit } from "./timecontrol";
import { beginDrag, hitSun, moveDrag, type DragState } from "./scrub";
import { ENTRY_MAX, ENTRY_MIN } from "./timeentry";
import { isTap, ringAt } from "./ringtap";
import { RING_HINT } from "./hint";
import { FACE } from "../ui/clockface";
import { lineParts } from "./glyphs";
import { buildGrain } from "../ui/grain";
import { drawRingSwatch, SWATCH_H, SWATCH_W, swatchKey } from "../ui/ringkey";
import { photoAlt, photoCaption, photoFor } from "../ui/photos";

/** Every element the page addresses, by role. Values are the ids in index.html. */
export const IDS = {
  firmament: "firmament",
  sky: "sky",
  transcript: "sky-transcript",
  verseText: "verse-text",
  verseRef: "verse-ref",
  when: "when",
  heroKind: "hero-k",
  heroValue: "hero-v",
  heroAt: "hero-at",
  zoneNote: "zone-note",
  passion: "passion",
  observing: "observing",
  observingToggle: "observing-toggle",
  sunBearing: "sun-bearing",
  moonBearing: "moon-bearing",
  twilight: "twilight",
  orbitOpen: "orbit-open",
  orbitClose: "orbit-close",
  orbitDialog: "orbit-dialog",
  orbitChart: "orbit-chart",
  orbitList: "orbit-list",
  orbitWhen: "orbit-when",
  orbitNotice: "orbit-notice",
  orbitBack: "orbit-back",
  orbitForward: "orbit-forward",
  earthOpen: "earth-open",
  earthDialog: "earth-dialog",
  earthClose: "earth-close",
  earthCanvas: "earth-map",
  earthReading: "earth-reading",
  earthWhen: "earth-when",
  earthHome: "earth-home",
  earthLat: "earth-lat",
  earthLon: "earth-lon",
  gauges: "gauges",
  gaugeBody: "gauge-body",
  gaugeReading: "gauge-reading",
  altNeedle: "alt-needle",
  azNeedle: "az-needle",
  sunPeak: "sun-peak",
  moonPeak: "moon-peak",
  jumpFeedback: "jump-feedback",
  prevYear: "prev-year",
  nextYear: "next-year",
  midnight: "midnight",
  play: "play",
  reverse: "reverse",
  pace: "pace",
  sunRise: "rise",
  sunSet: "set",
  moonPhase: "moon",
  moonRise: "moon-rise",
  moonSet: "moon-set",
  station: "station",
  stationBay: "station-bay",
  stationBar: "stationbar",
  sites: "sites",
  siteCurrent: "site-current",
  siteName: "site-name",
  saveSite: "save-site",
  siteNotice: "site-notice",
  siteList: "site-list",
  latIn: "lat-in",
  lonIn: "lon-in",
  cityIn: "city-in",
  cityList: "city-list",
  setStation: "set-station",
  locate: "locate",
  stationStatus: "station-status",
  clock: "timeline",
  zone: "zone",
  steppers: "steppers",
  now: "now",
  freeze: "freeze",
  screenToggle: "screen-toggle",
  screenNotice: "screen-notice",
  guideToggle: "guide-toggle",
  sharePanel: "share",
  shareArea: "share-area",
  shareCopy: "share-copy",
  shareUrl: "share-url",
  shareResult: "share-result",
  sharedBanner: "shared-banner",
  sharedDescription: "shared-description",
  exitShared: "exit-shared",
  /* Typing a date and time (DEC-057): the word that opens it, the row, the field. */
  timeToggle: "time-toggle",
  timeEntry: "time-entry",
  timeInput: "time-input",
  /* Error reporting (DEC-041). */
  trouble: "trouble",
  troubleNote: "trouble-note",
  troubleOpen: "trouble-open",
  troubleDismiss: "trouble-dismiss",
  troubleReport: "trouble-report",
  troubleText: "trouble-text",
  troubleCopy: "trouble-copy",
  troubleCopied: "trouble-copied",
  tonightToggle: "tonight-toggle",
  tonightNote: "tonight-note",
  tonightList: "tonight-list",
  tonightAll: "tonight-all",
  /* The ring key, the lit ring's echo line and the first-visit hint (DEC-055). */
  ringKey: "ring-key",
  ringEcho: "ring-echo",
  ringHint: "ring-hint",
  /* The three views (DEC-038): the selector, one panel per mode, and the
   * shared station/time line the focused views stand on. */
  modes: "modes",
  stage: "stage",
  viewDay4: "view-day4",
  planetsList: "planets-list",
  planetsNote: "planets-note",
  viewConstellations: "view-constellations",
  viewPlanets: "view-planets",
  focusContext: "focus-context",
  focusStation: "focus-station",
  focusClock: "focus-clock",
  focusZone: "focus-zone",
  /* The Constellations view (REQ-015): the chart, its words, the two lists. */
  chartStage: "chart-stage",
  chart: "chart",
  chartTitle: "chart-title",
  chartStatus: "chart-status",
  chartTracked: "chart-tracked",
  chartWhere: "chart-where",
  chartVis: "chart-vis",
  chartNote: "chart-note",
  chartLoad: "chart-load",
  skyNote: "sky-note",
  skyUp: "sky-up",
  skyRising: "sky-rising",
} as const;

/** What the shell can tell the app about. */
export interface ShellHandlers {
  /** Rotate the time scale and its pointer coordinates together. */
  readonly onOrientation: (midnight: boolean) => void;
  readonly onOrbits: (open: boolean) => void;
  readonly onStep: (unit: StepUnit, dir: 1 | -1) => boolean;
  /** A jump (DEC-057, amended 2026-12-04): the viewer pressed the sun bay's
   * sunrise or sunset, or an open planet row's RISE, PEAK or SET, and asks
   * for that body's next event of that kind after the displayed instant. */
  readonly onJump: (body: JumpBody, kind: JumpKind) => void;
  readonly onNow: () => void;
  /** Freeze-time (DEC-051): hold the clock where it is, or release it. */
  readonly onFreeze: () => void;
  /** The viewer left a date and time in the entry field (DEC-057). The string
   * is the field's own, handed over unread: the shell knows no instants. */
  readonly onTimeEntry: (value: string) => void;
  /** The visitor asked to see the composed problem report. */
  readonly onReport: () => void;
  readonly share: (area: boolean) => string | null;
  readonly sharedArea: "approximate" | "own" | "invalid" | null;
  /** The visitor declined to report it and wants the notice gone (DEC-052). */
  readonly onDismissTrouble: () => void;
  readonly onStation: (station: Station) => void;
  readonly onLocate: () => void;
  /** Cities for what was typed in the station's search (DEC-060), best first;
   * [] when nothing matches; null when the list is not in (its file failed
   * to load), which is not the same as no match. */
  readonly searchCities: (query: string) => readonly CityOption[] | null;
  /** The viewer picked one of those cities, by its option id. */
  readonly onCity: (id: number) => void;
  /** The viewer tapped a planet row, a key button or a ring on the dial
   * (DEC-055); null releases the lit ring. */
  readonly onLit: (name: string | null) => void;
  /** The sun was dragged by this many more dial hours since the last call.
   * The calls of one drag add up to the whole journey, through as many
   * midnights as the pointer went round (REQ-017). */
  readonly onScrub: (deltaHours: number) => void;
  /** The stage changed size; the app should refit and repaint. */
  readonly onResize: () => void;
  /** The viewer chose a view: Day 4, Constellations or Planets. */
  readonly onMode: (mode: Mode) => void;
  /** The viewer chose a constellation to chart. */
  readonly onChart: (name: string) => void;
}

/** The canvases, sized, with the geometry the painters need. */
export interface Stage {
  readonly dial: CanvasRenderingContext2D | null;
  readonly firmament: CanvasRenderingContext2D | null;
  /** Device pixels across the dial canvas. */
  readonly W: number;
  /** The band's face radius in device pixels; ring radii are fractions of it. */
  readonly R: number;
  readonly dpr: number;
  readonly viewport: { readonly width: number; readonly height: number };
  /** The constellation chart canvas, and its device pixels across; 0 until first shown. */
  readonly chart: CanvasRenderingContext2D | null;
  readonly chartW: number;
}

export interface Shell {
  /** Size the canvases to the stage; returns the new geometry. */
  fit(): Stage;
  /** Write the whole Scene to the DOM. */
  paint(scene: Scene): void;
  /** Whether the clock is held (DEC-051). This is control state, not a readout:
   * the Scene has no opinion about how the displayed instant was chosen, so the
   * pressed state is written here rather than read out of a Scene field. */
  showFrozen(frozen: boolean): void;
  /** Error reporting (DEC-041): show the affordance with a plain count, or hide
   * it entirely when nothing has failed. */
  showTrouble(count: number): void;
  /** Put the composed report in the field the visitor copies. */
  showReport(report: string): void;
  /** Confirm a copy without claiming a channel: DEC-041 sends nothing itself. */
  reportCopied(ok: boolean): void;
  /** Whether the TONIGHT fold is open (the programme paints only then). */
  isFoldOpen(): boolean;
  /** Remember the current station, refresh its fields and close the editor. */
  showStation(station: Station): void;
  /** Show a one-line status under the station entry; "" clears it. */
  stationStatus(text: string): void;
  setLocating(pending: boolean): void;
  /** A jump that found nothing to go to: its words under the planet's times,
   * where it was pressed; "" clears it. The sun always finds its event. */
  jumpNote(planet: string, text: string): void;
  /** Clear every planet's jump note: what it answered has changed. */
  clearJumpNotes(): void;
  /** Show one view and mark its tab; the others are hidden, not removed. */
  showMode(mode: Mode): void;
  /** A one-line note under the chart's words ("loading chart…"); "" clears it. */
  chartStatus(text: string): void;
  /** The first-visit hint (DEC-055): shown until a planet has been lit or
   * released once. Viewer state, like the lit ring, so main.ts decides. */
  showHint(show: boolean): void;
}

type Role = keyof typeof IDS;
type Found = Partial<Record<Role, HTMLElement>>;

/** One result in the station's city search: an id the handler understands,
 * the name as listed, and the line under it ("Texas, US · CST"). */
export interface CityOption {
  readonly id: number;
  readonly name: string;
  readonly detail: string;
}

/** The units the rail carries, finest first: the second and the minute are
 * there because Parker asked for them beside the others (REQ-017). */
const SHOWN_UNITS: ReadonlySet<StepUnit> = new Set(["second", "minute", "hour", "day", "month", "phase"]);

/** How many glance rows the ledger shows; the rest live behind the fold. */
const GLANCE_SLOTS = GLANCE_ROWS;

/** A glance slot is one row element, rebuilt only when its kind changes: a
 * real button for a planet (the control for its ring), a plain row for a
 * constellation. The list stays three `.lrow` elements in order. */
interface Slot {
  row: HTMLElement;
  kind: "planet" | "sky" | null;
  swatch: HTMLElement;
  label: HTMLElement;
  line: HTMLElement;
}

/** One row of the Planets view: the button, and the details it expands. */
interface PlanetSlot {
  readonly root: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly swatch: HTMLElement;
  readonly label: HTMLElement;
  readonly line: HTMLElement;
  readonly detail: HTMLElement;
  readonly rise: HTMLElement;
  readonly peak: HTMLElement;
  readonly set: HTMLElement;
  /** Under the times: why a jump went nowhere, else empty and hidden. */
  readonly jumpNote: HTMLElement;
  readonly where: HTMLElement;
  readonly visibility: HTMLElement;
  readonly arcNote: HTMLElement;
  /** The reference photo (WI-033): absent for a planet without one. */
  readonly photo: PhotoSlot | null;
}

/** One button of the ring key (DEC-055): its swatch and its name. */
interface KeySlot {
  readonly button: HTMLButtonElement;
  readonly swatch: HTMLElement;
  readonly label: HTMLElement;
}

/** A planet's reference photo: the band takes the row's colour, and `src`
 * moves onto the image the first time the row is open on screen. */
interface PhotoSlot {
  readonly figure: HTMLElement;
  readonly band: HTMLElement;
  readonly img: HTMLImageElement;
  readonly src: string;
}

/**
 * Find the elements, wire the handlers, return the shell. Elements that are
 * missing are logged once and painted around. Never throws.
 */
export function bind(doc: Document, handlers: ShellHandlers, midnight = false): Shell {
  const win = doc.defaultView ?? window;
  const els = lookup(doc);

  const dial = asCanvas(els.sky);
  const ctx = dial?.getContext("2d") ?? null;
  const firm = asCanvas(els.firmament);
  const fctx = firm?.getContext("2d") ?? null;
  const chartCanvas = asCanvas(els.chart);
  const chartCtx = chartCanvas?.getContext("2d") ?? null;

  let W = 0;
  let R = 0;
  let DPR = 1;
  let chartW = 0;
  let lastScene: Scene | null = null;
  /** The date-and-time field (DEC-057); null when the page has none. */
  const timeInput = asInput(els.timeInput);
  /** What the shell last wrote into that field. The field's own `value` is
   * no guide: a browser hands "…T19:00:00" back as "…T19:00", so comparing
   * against it would rewrite the field on every tick of a whole minute. */
  let entryShown: string | null = null;

  const setText = (role: Role, text: string): void => {
    const e = els[role];
    if (e !== undefined) e.textContent = text;
  };
  /** A readout line with glyphs and separators (DEC-053): rendered as parts
   * that wrap only at a separator, each glyph carrying its spoken word. The
   * element's textContent is the line, byte for byte. Rebuilt only when the
   * line changes, since the shell paints every tick. */
  const lineMemo = new WeakMap<HTMLElement, string>();
  const renderLine = (el: HTMLElement | undefined, line: string, spoken = true): void => {
    if (el === undefined || lineMemo.get(el) === line) return;
    lineMemo.set(el, line);
    // An empty line leaves the element empty — no empty span — so a rule like
    // `.ringecho:empty{display:none}` can take the line out of the layout.
    if (line === "") {
      el.replaceChildren();
      return;
    }
    el.replaceChildren(lineFragment(doc, line, spoken));
  };
  const setLine = (role: Role, line: string): void => renderLine(els[role], line);

  /* ————— fit ————— */
  /** The largest square a stage's CONTENT box holds (a canvas sized to the
   * border box overflows into whatever sits above and below), applied to the
   * canvas; 0 while the stage is hidden, so a hidden canvas keeps its size. */
  const squareFor = (canvas: HTMLCanvasElement | null): number => {
    const parent = canvas?.parentElement ?? null;
    const box = parent?.getBoundingClientRect() ?? null;
    if (canvas === null || parent === null || box === null || box.width <= 0) return 0;
    const pad = win.getComputedStyle(parent);
    const innerW = box.width - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
    const innerH = box.height - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    const portrait = win.matchMedia("(max-width: 720px)").matches;
    const size = Math.max(120, Math.floor(portrait
      ? Math.min(innerW, win.innerHeight * 0.52)
      : Math.min(innerW, innerH)));
    DPR = Math.min(win.devicePixelRatio || 1, 2);
    canvas.width = size * DPR;
    canvas.height = size * DPR;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    return size * DPR;
  };
  const fit = (): Stage => {
    const dialPx = squareFor(dial);
    // A hidden stage (another view is showing) keeps its last size; it is
    // refitted the moment Day 4 returns.
    if (dial !== null && dialPx > 0) {
      W = dialPx;
      // The rete rides outside the band, so the band yields the rim to it.
      R = (W * 0.5 * FACE.dialOuter) / FACE.reteOuter;
      if (ctx !== null) buildGrain(ctx);
    }
    const chartPx = squareFor(chartCanvas);
    if (chartPx > 0) chartW = chartPx;
    if (firm !== null && fctx !== null) {
      const d = Math.min(win.devicePixelRatio || 1, 1.5);
      firm.width = Math.floor(win.innerWidth * d);
      firm.height = Math.floor(win.innerHeight * d);
      fctx.setTransform(d, 0, 0, d, 0, 0);
    }
    return {
      dial: ctx,
      firmament: fctx,
      W,
      R,
      dpr: DPR,
      viewport: { width: win.innerWidth, height: win.innerHeight },
      chart: chartCtx,
      chartW,
    };
  };

  /* ————— the swatches: each a piece of its ring (DEC-055) ————— */
  /** Paint a row's or a key's swatch as the rete draws the ring, in a canvas
   * made once; repaints only when what it shows has changed. */
  const paintSwatch = (host: HTMLElement, name: string, color: string, rete: readonly SceneRing[]): void => {
    const ring = rete.find((r) => r.name === name) ?? null;
    const dpr = Math.min(win.devicePixelRatio || 1, 3);
    const key = swatchKey(ring, color, dpr);
    if (host.dataset["key"] === key) return;
    let canvas = host.firstElementChild;
    if (!(canvas instanceof HTMLCanvasElement)) {
      canvas = doc.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      host.replaceChildren(canvas);
    }
    const ctx = (canvas as HTMLCanvasElement).getContext("2d");
    if (ctx === null) return;
    host.dataset["key"] = key;
    (canvas as HTMLCanvasElement).width = Math.round(SWATCH_W * dpr);
    (canvas as HTMLCanvasElement).height = Math.round(SWATCH_H * dpr);
    drawRingSwatch(ctx, dpr, ring, color);
  };

  /* ————— the ledger: three glance slots, built once ————— */
  /** A planet row is the control for its ring: tap to light, tap to release. */
  const toggleLit = (name: string, lit: boolean): void => handlers.onLit(lit ? null : name);

  /* ————— the ring key: five buttons in ring order, built once (DEC-055) ————— */
  const keySlots = new Map<string, KeySlot>();
  const paintKey = (planets: readonly ScenePlanet[], rete: readonly SceneRing[]): void => {
    const host = els.ringKey;
    if (host === undefined) return;
    for (const p of planets) {
      let slot = keySlots.get(p.name);
      if (slot === undefined) {
        const built = keyButton(doc, p.name);
        built.button.addEventListener("click", () =>
          toggleLit(p.name, built.button.getAttribute("aria-pressed") === "true"));
        host.appendChild(built.button);
        keySlots.set(p.name, built);
        slot = built;
      }
      slot.button.setAttribute("aria-pressed", String(p.lit));
      slot.button.classList.toggle("chosen", p.lit);
      slot.button.classList.toggle("is-up", p.up);
      paintSwatch(slot.swatch, p.name, p.color, rete);
    }
  };

  /** A fresh row of the given kind; planet rows are buttons for their ring. */
  const buildRow = (kind: "planet" | "sky"): Omit<Slot, "kind"> => {
    if (kind === "planet") {
      const b = planetButton(doc);
      b.button.addEventListener("click", () => {
        toggleLit(b.button.dataset["planet"] ?? "", b.button.classList.contains("chosen"));
      });
      return { row: b.button, swatch: b.swatch, label: b.label, line: b.line };
    }
    const row = doc.createElement("div");
    row.className = "lrow";
    const label = doc.createElement("span");
    label.className = "n";
    const line = doc.createElement("span");
    line.className = "d";
    row.append(label, line);
    return { row, swatch: label, label, line };
  };

  const slots: Slot[] = [];
  if (els.tonightList !== undefined) {
    for (let i = 0; i < GLANCE_SLOTS; i++) {
      const built = buildRow("sky");
      built.row.hidden = true;
      els.tonightList.appendChild(built.row);
      slots.push({ ...built, kind: null });
    }
  }

  const paintGlance = (rows: readonly SceneRow[], rete: readonly SceneRing[]): void => {
    slots.forEach((slot, i) => {
      const row = rows[i];
      if (row === undefined) {
        slot.row.hidden = true;
        return;
      }
      const kind = row.color === null ? "sky" : "planet";
      if (kind !== slot.kind) {
        const built = buildRow(kind);
        slot.row.replaceWith(built.row);
        Object.assign(slot, built, { kind });
      }
      slot.row.hidden = false;
      slot.row.classList.toggle("is-up", row.up);
      slot.label.textContent = row.name;
      renderLine(slot.line, row.line);
      if (kind === "planet") {
        slot.row.classList.toggle("chosen", row.lit);
        slot.row.setAttribute("aria-pressed", String(row.lit));
        slot.row.dataset["planet"] = row.name;
        slot.row.setAttribute("aria-description", ringDescription(row.name));
        // The swatch is the legend for the rings on the rete (DEC-034), drawn
        // as a piece of the ring itself (DEC-055).
        paintSwatch(slot.swatch, row.name, row.color ?? "", rete);
        slot.label.style.color = row.color ?? "";
      }
    });
  };

  /* ————— the Planets view: five rows, built once, each a real button ————— */
  const planetSlots = new Map<string, PlanetSlot>();
  /* ————— jumps (DEC-057, amended 2026-12-04) —————
     A press clears any earlier "does not rise" note first, so a note always
     answers the press just made and never an older one. */
  const setNote = (slot: PlanetSlot, text: string): void => {
    slot.jumpNote.textContent = text;
    slot.jumpNote.hidden = text === "";
  };
  const clearJumpNotes = (): void => {
    if (els.jumpFeedback) els.jumpFeedback.hidden = true;
    for (const slot of planetSlots.values()) setNote(slot, "");
  };
  const jump = (body: JumpBody, kind: JumpKind): void => {
    clearJumpNotes();
    handlers.onJump(body, kind);
  };
  const jumpNote = (planet: string, text: string): void => {
    const slot = planetSlots.get(planet);
    if (slot !== undefined) setNote(slot, text);
    else if (els.jumpFeedback) {
      els.jumpFeedback.textContent = text;
      els.jumpFeedback.hidden = false;
    }
  };
  const paintPlanets = (planets: readonly ScenePlanet[], rete: readonly SceneRing[]): void => {
    const host = els.planetsList;
    if (host === undefined) return;
    for (const p of planets) {
      let slot = planetSlots.get(p.name);
      if (slot === undefined) {
        const built = planetRow(doc, p.name, jump);
        built.button.addEventListener("click", () => toggleLit(p.name, built.button.classList.contains("chosen")));
        host.appendChild(built.root);
        planetSlots.set(p.name, built);
        slot = built;
      }
      slot.root.classList.toggle("is-up", p.up);
      slot.root.classList.toggle("chosen", p.lit);
      slot.button.classList.toggle("chosen", p.lit);
      slot.button.setAttribute("aria-pressed", String(p.lit));
      slot.button.setAttribute("aria-expanded", String(p.lit));
      paintSwatch(slot.swatch, p.name, p.color, rete);
      slot.label.style.color = p.color;
      slot.label.textContent = p.name;
      renderLine(slot.line, p.line);
      slot.detail.hidden = !p.lit;
      // A closed row forgets why its last jump went nowhere.
      if (!p.lit) setNote(slot, "");
      // The RISE / PEAK / SET keys beside these already say the word, so the
      // glyphs here are hidden from a reader rather than spoken twice.
      renderLine(slot.rise, p.rise, false);
      renderLine(slot.peak, p.peak, false);
      renderLine(slot.set, p.set, false);
      slot.where.textContent = p.where;
      slot.visibility.textContent = p.visibility;
      slot.arcNote.textContent = p.arcNote;
      if (slot.photo !== null) {
        // The band is the same colour as the swatch and the ring: one token, never two.
        slot.photo.band.style.background = p.color;
        slot.photo.figure.style.borderColor = p.color;
        // Fetch the picture only once the open row is actually on screen: the
        // Planets view is painted every tick even while hidden, and Day 4's
        // ring taps must never ask for a photo.
        const shown = els.viewPlanets !== undefined && !els.viewPlanets.hidden;
        if (p.lit && shown && !slot.photo.img.hasAttribute("src")) {
          slot.photo.img.src = slot.photo.src;
        }
      }
    }
  };

  /* ————— the fold: the programme, rebuilt only when its words change ————— */
  const fold = els.tonightToggle?.closest(".tonight") ?? null;
  const isFoldOpen = (): boolean => fold?.classList.contains("open") ?? false;
  let programmeKey = "";

  const paintProgramme = (
    programme: readonly SceneMovement[], footnote: string, rete: readonly SceneRing[],
  ): void => {
    const host = els.tonightAll;
    if (host === undefined || !isFoldOpen()) return;
    const key = programme
      .map((m) => `${m.title}|${m.rows.map((r) => `${r.name}${r.line}${r.lit ? "*" : ""}${r.up ? "^" : ""}`).join("|")}`)
      .join("\n") + `\n${footnote}`;
    if (key === programmeKey) return;
    programmeKey = key;

    const frag = doc.createDocumentFragment();
    for (const movement of programme) {
      frag.append(sectionHeader(doc, movement.title, movement.rows.length));
      // Planets keep the ledger's full row; the constellations fold into columns.
      if (movement.rows.some((r) => r.color !== null)) {
        for (const row of movement.rows) {
          frag.append(ledgerRow(doc, row, toggleLit, (swatch, name, color) => paintSwatch(swatch, name, color, rete)));
        }
      } else {
        const cols = doc.createElement("div");
        cols.className = "cols";
        for (const row of movement.rows) cols.append(columnRow(doc, row));
        frag.append(cols);
      }
    }
    const foot = doc.createElement("div");
    foot.className = "tonight-foot";
    foot.textContent = footnote;
    frag.append(foot);
    host.replaceChildren(frag);
  };

  els.tonightToggle?.addEventListener("click", () => {
    const open = !isFoldOpen();
    fold?.classList.toggle("open", open);
    els.tonightToggle?.setAttribute("aria-expanded", String(open));
    if (els.tonightAll !== undefined) els.tonightAll.hidden = !open;
    programmeKey = ""; // render immediately on open
    if (lastScene !== null) paint(lastScene);
  });

  /* ————— paint ————— */
  const orrery = els.orbitDialog as HTMLDialogElement | undefined;
  els.orbitOpen?.addEventListener("click", () => {
    setText("orbitNotice", "");
    orrery?.showModal();
    handlers.onOrbits(true);
  });
  els.orbitClose?.addEventListener("click", () => orrery?.close());
  orrery?.addEventListener("close", () => handlers.onOrbits(false));
  // Only announce deliberate steps. The visible clock can change every second.
  const stepOrbit = (dir: 1 | -1): void => {
    const moved = handlers.onStep("month", dir);
    setText("orbitNotice", moved ? els.orbitWhen?.textContent ?? "" : "Date outside the supported years.");
  };
  els.orbitBack?.addEventListener("click", () => stepOrbit(-1));
  els.orbitForward?.addEventListener("click", () => stepOrbit(1));
  const paintOrbits = (scene: Scene): void => {
    if (!orrery?.open || !els.orbitList) return;
    const ctx = asCanvas(els.orbitChart)?.getContext("2d");
    if (ctx) drawOrrery(ctx, scene.orbits);
    const date = scene.readouts.when + " · " + scene.readouts.zone;
    if (els.orbitWhen?.textContent !== date) setText("orbitWhen", date);
    for (const [i, dot] of scene.orbits.entries()) {
      const list = els.orbitList;
      const item = list.children[i] ?? list.appendChild(list.ownerDocument.createElement("li"));
      if (item.textContent !== dot.reading) item.textContent = dot.reading;
    }
  };

  const globe = els.earthDialog as HTMLDialogElement | undefined;
  const mapCanvas = asCanvas(els.earthCanvas);
  const latitude = asInput(els.earthLat);
  const longitude = asInput(els.earthLon);
  let inspected: Scene["earth"]["station"] | null = null;
  const paintMap = (): void => {
    if (!globe?.open || !lastScene || !latitude || !longitude) return;
    const point = inspected ?? lastScene.earth.station;
    const map = earthMap(lastScene.earth, point);
    latitude.value = String(point.lat);
    longitude.value = String(point.lon);
    setText("earthWhen", lastScene.readouts.when + " · " + lastScene.readouts.zone);
    if (els.earthReading?.textContent !== map.description) setText("earthReading", map.description);
    const context = mapCanvas?.getContext("2d");
    if (context) drawMap(context, map);
  };
  const openEarth = (): void => {
    inspected = null;
    globe?.showModal();
    paintMap();
  };
  els.earthOpen?.addEventListener("click", openEarth);
  els.earthClose?.addEventListener("click", () => globe?.close());
  els.earthHome?.addEventListener("click", () => { inspected = null; paintMap(); });
  for (const slider of [latitude, longitude]) slider?.addEventListener("input", () => {
    if (!latitude || !longitude) return;
    inspected = { lat: latitude.valueAsNumber, lon: longitude.valueAsNumber };
    paintMap();
  });
  mapCanvas?.addEventListener("click", e => {
    const rect = mapCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    inspected = mapPoint((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    paintMap();
  });

  const paintGauges = (): void => {
    if (!els.gauges?.hasAttribute("open") || !lastScene) return;
    const choice = (els.gaugeBody as HTMLSelectElement | undefined)?.value;
    const gauge = lastScene.gauges.find(g => g.name === choice);
    setText("gaugeReading", gauge?.reading ?? "Position unavailable");
    for (const [needle, angle] of [[els.altNeedle, gauge?.fromHorizon], [els.azNeedle, gauge?.fromNorth]] as const) {
      needle?.setAttribute("visibility", angle === undefined ? "hidden" : "visible");
      if (angle !== undefined) needle?.setAttribute("transform", "rotate(" + angle + ")");
    }
  };
  els.gauges?.addEventListener("toggle", paintGauges);
  els.gaugeBody?.addEventListener("change", paintGauges);

  const paint = (scene: Scene): void => {
    lastScene = scene;
    paintOrbits(scene);
    paintGauges();
    paintMap();
    const r = scene.readouts;
    setText("verseText", r.verse);
    setText("verseRef", r.verseRef);
    setLine("when", r.when);
    setText("heroKind", r.heroKind);
    setText("heroValue", r.heroValue);
    setText("heroAt", r.heroAt);
    setText("zoneNote", r.zoneNote);
    setText("passion", r.passion);
    setText("sunBearing", r.sunBearing);
    setText("moonBearing", r.moonBearing);
    setText("twilight", r.twilight);
    setLine("sunRise", r.sunRise);
    setLine("sunSet", r.sunSet);
    setText("moonPhase", r.moonPhase);
    setLine("moonRise", r.moonRise);
    setLine("moonSet", r.moonSet);
    setText("station", r.station);
    if (els.station !== undefined && els.station.title !== r.stationLabel) {
      els.station.title = r.stationLabel;
      // The name stays the visible words; the rest is the description (DEC-060).
      els.station.setAttribute("aria-description", `${r.stationLabel}. Change station`);
    }
    setText("clock", r.clock);
    setText("zone", r.zone);
    setLine("ringEcho", r.ringEcho);
    setText("transcript", scene.spoken);

    // The whole page follows the light (DEC-010).
    doc.documentElement.style.setProperty("--print-0", scene.light.deep);
    doc.documentElement.style.setProperty("--print-1", scene.light.field);

    els.clock?.classList.toggle("shifted", scene.marks.travelled);
    els.when?.classList.toggle("shifted", scene.marks.travelled);
    els.now?.classList.toggle("armed", scene.marks.travelled);
    // The entry shows the instant on the dial — but never while the viewer is
    // in the field, or every tick would overwrite what they are typing.
    if (timeInput !== null && doc.activeElement !== timeInput && entryShown !== r.entryValue) {
      timeInput.value = r.entryValue;
      entryShown = r.entryValue;
    }

    paintKey(scene.planets, scene.rete);
    paintGlance(scene.tonight.glance, scene.rete);
    setText("tonightNote", scene.tonight.note);
    paintProgramme(scene.tonight.programme, scene.tonight.footnote, scene.rete);

    paintPlanets(scene.planets, scene.rete);
    setText("planetsNote", scene.tonight.note);

    // The chosen constellation, and the two lists to choose from.
    const c = scene.constellation;
    renderLine(els.chartTitle, c === null ? "Choose a constellation" : `${c.starred ? "★ " : ""}${c.name}`);
    setText("chartStatus", c?.status ?? "");
    setText("chartTracked", c?.tracked ?? "");
    setText("chartWhere", c?.where ?? "");
    setText("chartVis", c?.visibility ?? "");
    setText("chartNote", c?.note ?? "");
    setText("skyNote", scene.tonight.note);
    paintSky(scene.tonight.programme);

    // The focused views stand on the same station and clock as Day 4.
    setText("focusStation", r.station);
    setText("focusClock", r.clock);
    setText("focusZone", r.zone);
    els.focusClock?.classList.toggle("shifted", scene.marks.travelled);
  };

  /* ————— the Constellations view: two lists, rebuilt only when their words change ————— */
  let skyKey = "";
  const paintSky = (programme: readonly SceneMovement[]): void => {
    const hostUp = els.skyUp;
    const hostRising = els.skyRising;
    if (hostUp === undefined || hostRising === undefined) return;
    const up = programme[1]?.rows ?? [];
    const rising = programme[2]?.rows ?? [];
    const key = [...up, ...rising].map((r) => `${r.name}${r.line}${r.lit ? "*" : ""}${r.up ? "^" : ""}`).join("|");
    if (key === skyKey) return;
    skyKey = key;
    for (const [host, rows] of [[hostUp, up], [hostRising, rising]] as const) {
      const frag = doc.createDocumentFragment();
      for (const row of rows) frag.append(skyButton(doc, row, handlers.onChart));
      host.replaceChildren(frag);
    }
  };
  const chartStatus = (text: string): void => setText("chartLoad", text);

  /* ————— the modes: one row of tabs, one panel each (DEC-038) ————— */
  const views: Readonly<Record<Mode, HTMLElement | undefined>> = {
    day4: els.viewDay4,
    constellations: els.viewConstellations,
    planets: els.viewPlanets,
  };
  const tabs = new Map<Mode, HTMLButtonElement>();
  if (els.modes !== undefined) {
    for (const { mode, label } of MODES) {
      const tab = doc.createElement("button");
      tab.type = "button";
      tab.id = `tab-${mode}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", "false");
      tab.setAttribute("aria-controls", views[mode]?.id ?? "");
      tab.tabIndex = -1;
      tab.textContent = label;
      tab.addEventListener("click", () => handlers.onMode(mode));
      // Arrow keys walk the row; Home and End jump to its ends.
      tab.addEventListener("keydown", (e) => {
        const next: Mode | null =
          e.key === "ArrowRight" || e.key === "ArrowDown" ? stepMode(mode, 1)
          : e.key === "ArrowLeft" || e.key === "ArrowUp" ? stepMode(mode, -1)
          : e.key === "Home" ? (MODES[0]?.mode ?? mode)
          : e.key === "End" ? (MODES[MODES.length - 1]?.mode ?? mode)
          : null;
        if (next === null) return;
        e.preventDefault();
        motion.stop();
        handlers.onMode(next);
        tabs.get(next)?.focus();
      });
      els.modes.appendChild(tab);
      tabs.set(mode, tab);
    }
  }
  const showMode = (mode: Mode): void => {
    for (const { mode: m } of MODES) {
      const view = views[m];
      if (view !== undefined) view.hidden = m !== mode;
      const tab = tabs.get(m);
      if (tab !== undefined) {
        tab.setAttribute("aria-selected", String(m === mode));
        tab.tabIndex = m === mode ? 0 : -1;
      }
    }
    if (els.focusContext !== undefined) els.focusContext.hidden = mode === "day4";
    // The dial is shared by Day 4 and Planets; Constellations has its own view.
    if (els.stage !== undefined) els.stage.hidden = mode === "constellations";
    // The page's own layout rules may differ by view (the Constellations lists scroll).
    doc.documentElement.dataset["mode"] = mode;
  };
  const showHint = (show: boolean): void => {
    const hint = els.ringHint;
    if (hint === undefined) return;
    hint.textContent = RING_HINT;
    hint.hidden = !show;
  };
  const updateScreen = (): void => {
    const action = screenAction(doc);
    if (els.screenToggle) {
      els.screenToggle.hidden = action === null;
      els.screenToggle.textContent = action ?? "";
    }
    setText("screenNotice", "");
  };
  updateScreen();
  doc.addEventListener("fullscreenchange", updateScreen);
  els.screenToggle?.addEventListener("click", async () => {
    const message = await toggleScreen(doc);
    updateScreen();
    setText("screenNotice", message);
  });

  if (handlers.sharedArea && els.sharedBanner) {
    els.sharedBanner.hidden = false;
    setText("sharedDescription", handlers.sharedArea === "invalid"
      ? "This sky link is invalid. Your usual view is open."
      : handlers.sharedArea === "own"
      ? "Shared view · opened on hold at your station."
      : "Shared view · opened on hold at an approximate location.");
  }
  els.exitShared?.addEventListener("click", () => win.location.replace(win.location.pathname));
  const area = asInput(els.shareArea);
  const link = asInput(els.shareUrl);
  let copyRevision = 0;
  const clearShare = (): void => {
    copyRevision++;
    if (link) { link.value = ""; link.hidden = true; }
    setText("shareResult", "");
  };
  if (area) area.checked = false;
  area?.addEventListener("change", clearShare);
  els.sharePanel?.addEventListener("toggle", () => {
    if (!els.sharePanel?.hasAttribute("open")) {
      clearShare();
      if (area) area.checked = false;
    }
  });
  els.shareCopy?.addEventListener("click", async () => {
    clearShare();
    const revision = copyRevision;
    const include = area?.checked === true;
    if (area) area.checked = false;
    const fragment = handlers.share(include);
    if (!fragment || !link) {
      setText("shareResult", "Check the date (years 1000–9999) and time zone before sharing.");
      return;
    }
    const url = win.location.origin + win.location.pathname + fragment;
    try {
      await win.navigator.clipboard.writeText(url);
      if (revision === copyRevision) setText("shareResult", include
        ? "Link copied with approximate location." : "Link copied without location.");
    } catch {
      if (revision !== copyRevision) return;
      link.value = url;
      link.hidden = false;
      link.focus();
      link.select();
      setText("shareResult", include ? "Copy this link with approximate location." : "Copy this link without location.");
    }
  });

  const showFrozen = (frozen: boolean): void => {
    // `aria-pressed` is the state; the visual is styled from it (`#freeze
    // [aria-pressed="true"]`), so there is no class to toggle. Toggling a
    // `.held` class here would be DOM mutation nothing reads.
    els.freeze?.setAttribute("aria-pressed", String(frozen));
    els.freeze?.setAttribute("aria-label", frozen ? "Let the clock run again" : "Hold the clock where it is");
  };

  /* ————— error reporting: an offer, never a transmission (DEC-041) ————— */
  const showTrouble = (count: number): void => {
    const box = els.trouble;
    if (box === undefined) return;
    // A working page shows none of this. Zero failures means hidden, not "0
    // problems" — an error strip on a healthy page is noise that trains people
    // to ignore it, which is exactly what a real failure must not be.
    //
    // The driver cannot prove this line is load-bearing: on a healthy page
    // `showTrouble` is never called at all, so breaking it changes nothing the
    // driver can see. The clause that matters is therefore asserted where it
    // lives — `erroreport.test.ts` covers the count, and this function is
    // reached only from the two capture handlers, each of which the driver
    // exercises by throwing.
    box.hidden = count === 0;
    if (count === 0) {
      // Hiding the strip must close the panel inside it, or dismissing would
      // leave an expanded, focused report stranded behind a hidden parent.
      if (els.troubleReport !== undefined) els.troubleReport.hidden = true;
      els.troubleOpen?.setAttribute("aria-expanded", "false");
      setText("troubleCopied", "");
      return;
    }
    setText(
      "troubleNote",
      count === 1
        ? "Something went wrong on this page."
        : `${count} things went wrong on this page.`,
    );
  };
  const showReport = (report: string): void => {
    const panel = els.troubleReport;
    const text = els.troubleText as HTMLTextAreaElement | undefined;
    if (panel !== undefined) panel.hidden = false;
    els.troubleOpen?.setAttribute("aria-expanded", "true");
    if (text !== undefined) text.value = report;
    setText("troubleCopied", "");
  };
  const reportCopied = (ok: boolean): void => {
    // Deliberately says what happened and nothing more: no "we'll look into it",
    // because nobody is notified. DEC-041's cost, said out loud.
    setText("troubleCopied", ok ? "copied" : "copy failed — select the text above");
  };

  /* ————— the rail: steppers and NOW ————— */
  // iOS Safari paints a button's :active state only while some ancestor listens
  // for touches; without this the rail's pressed colour never shows on an iPhone.
  // Passive and empty: it changes no behaviour, only lets the press be seen.
  doc.addEventListener("touchstart", () => {}, { passive: true });
  const motion = playback(win, (dir) => {
    els.play?.setAttribute("aria-pressed", String(dir === 1));
    els.reverse?.setAttribute("aria-pressed", String(dir === -1));
    setText("play", dir === 1 ? "Pause" : "Play");
    setText("reverse", dir === -1 ? "Pause" : "Reverse");
  });
  for (const [button, dir] of [[els.play, 1], [els.reverse, -1]] as const) {
    button?.addEventListener("click", () => {
      const unit = playbackUnit((els.pace as HTMLSelectElement | undefined)?.value ?? "");
      motion.play(dir, () => handlers.onStep(unit, dir));
    });
  }
  // Capture before another control changes the clock, station or view.
  doc.addEventListener("click", (e) => {
    // Reading a different bearing leaves the running clock alone.
    if (e.target === els.screenToggle || e.target === els.guideToggle ||
        (els.gauges && e.composedPath().includes(els.gauges))) return;
    if (e.target !== els.play && e.target !== els.reverse) motion.stop();
  }, true);
  doc.addEventListener("input", (e) => {
    if (e.target !== els.gaugeBody) motion.stop();
  }, true);
  dial?.addEventListener("pointerdown", motion.stop);
  els.observingToggle?.addEventListener("click", () => {
    if (!els.observing) return;
    els.observing.hidden = !els.observing.hidden;
    if (els.observing.hidden) {
      els.sharePanel?.removeAttribute("open");
      clearShare();
      if (area) area.checked = false;
    }
    els.observingToggle?.setAttribute("aria-expanded", String(!els.observing.hidden));
  });
  const top = els.midnight as HTMLInputElement | undefined;
  if (top) {
    top.checked = midnight;
    top.addEventListener("change", () => {
      handlers.onOrientation(top.checked);
    });
  }
  if (els.prevYear) motion.arrow(els.prevYear, () => handlers.onStep("year", -1));
  if (els.nextYear) motion.arrow(els.nextYear, () => handlers.onStep("year", 1));
  if (els.steppers !== undefined) {
    for (const { unit, label } of STEP_UNITS.filter((u) => SHOWN_UNITS.has(u.unit))) {
      const cell = doc.createElement("div");
      cell.className = "cell";
      const back = doc.createElement("button");
      back.textContent = "‹";
      back.setAttribute("aria-label", `Back one ${unit}`);
      motion.arrow(back, () => handlers.onStep(unit, -1));
      const name = doc.createElement("span");
      name.textContent = label;
      const fwd = doc.createElement("button");
      fwd.textContent = "›";
      fwd.setAttribute("aria-label", `Forward one ${unit}`);
      motion.arrow(fwd, () => handlers.onStep(unit, 1));
      cell.append(back, name, fwd);
      els.steppers.appendChild(cell);
    }
  }
  els.now?.addEventListener("click", () => handlers.onNow());
  // Both bays show the displayed day's events. For example, sunrise
  // and sunset, each a button that goes to the next one after the dial's
  // instant. Their words stay the readout's; what the press does is said
  // beside them, for a reader, as the planet rows do.
  for (const [role, body, kind] of [
    ["sunRise", "Sun", "rise"], ["sunSet", "Sun", "set"], ["sunPeak", "Sun", "peak"],
    ["moonRise", "Moon", "rise"], ["moonSet", "Moon", "set"], ["moonPeak", "Moon", "peak"],
  ] as const) {
    const el = els[role];
    el?.setAttribute("aria-description", jumpDescription(body, kind));
    el?.addEventListener("click", () => jump(body, kind));
  }

  /* ————— freeze: hold the clock, keep the controls (DEC-051) ————— */
  els.freeze?.addEventListener("click", () => handlers.onFreeze());

  /* ————— typing a date and time (DEC-057) —————
     SET TIME is a word on the rail that opens a row holding the browser's own
     date-and-time field: on a phone that is the system's picker, and nobody
     has to learn ours. The field's value is handed to the app as it stands;
     an instant is the app's business. Leaving the field lets the next paint
     put the dial's own instant back in it, so a value the app could not use
     (a cleared field, a year still being typed) never lingers as if it took. */
  if (timeInput !== null) {
    timeInput.min = ENTRY_MIN;
    timeInput.max = ENTRY_MAX;
    timeInput.addEventListener("change", () => {
      // The field now holds the viewer's words, not ours.
      entryShown = null;
      handlers.onTimeEntry(timeInput.value);
    });
    timeInput.addEventListener("blur", () => {
      entryShown = null;
      if (lastScene !== null) paint(lastScene);
    });
  }
  els.timeToggle?.addEventListener("click", () => {
    const row = els.timeEntry;
    if (row === undefined) return;
    const open = row.hidden;
    row.hidden = !open;
    els.timeToggle?.setAttribute("aria-expanded", String(open));
    // As the station entry does: opening it puts the reader in the field.
    if (open) timeInput?.focus();
  });

  /* ————— error reporting (DEC-041) —————
     The button opens a panel and nothing else: the report is already composed,
     and no handler here transmits anything, because there is nowhere to transmit
     it to. Copy is a clipboard write, which leaves the device. */
  els.troubleOpen?.addEventListener("click", () => {
    const panel = els.troubleReport;
    const open = panel !== undefined && panel.hidden === true;
    if (open) handlers.onReport();
    else if (panel !== undefined) panel.hidden = true;
    els.troubleOpen?.setAttribute("aria-expanded", String(open));
  });
  /* Dismiss is separate from copy on purpose (DEC-052). Copying is how the
     visitor takes the report away; dismissing is how they decline to, and the
     two are not the same act. Tying the notice's fate to the clipboard would
     hide a fault the moment someone pressed a key, including for the very
     visitor who copied it and then wanted to read it. */
  els.troubleDismiss?.addEventListener("click", () => handlers.onDismissTrouble());

  els.troubleCopy?.addEventListener("click", () => {
    const text = els.troubleText as HTMLTextAreaElement | undefined;
    const report = text?.value ?? "";
    if (report === "") {
      reportCopied(false);
      return;
    }
    // navigator.clipboard needs a secure context and a permission; a refused or
    // absent clipboard must leave the visitor able to select the text by hand,
    // so the failure path reports rather than throws.
    const clipboard = win.navigator?.clipboard;
    if (clipboard === undefined) {
      reportCopied(false);
      return;
    }
    void clipboard.writeText(report).then(
      () => reportCopied(true),
      () => reportCopied(false),
    );
  });

  /* ————— the station: the readout is the control (DEC-028) ————— */
  const latIn = asInput(els.latIn);
  const lonIn = asInput(els.lonIn);
  const bay = els.stationBay ?? els.station?.closest(".bay") ?? null;
  const cityIn = asInput(els.cityIn);
  const cityList = els.cityList;
  const setBayOpen = (open: boolean): void => {
    bay?.classList.toggle("open", open);
    els.stationBar?.classList.toggle("open", open);
    if (els.sites) els.sites.hidden = !open;
    if (open) renderSites(openSites(siteStore));
    els.station?.setAttribute("aria-expanded", String(open));
    // A name is what most people know of where they are: the search comes first.
    if (open) {
      (cityIn ?? latIn)?.focus();
      bay?.scrollIntoView?.({ block: "start", behavior: "instant" });
    } else closeCities();
  };
  /** The station as it was last shown, so SET on untouched fields keeps a
   * picked city's clock rather than quietly dropping it. */
  let shownStation: Station | null = null;

  /* City search (DEC-060): an ARIA combobox over a listbox. Arrow keys move
     the active option, Enter picks it, Escape closes the list; a tap picks. */
  let cityOptions: readonly CityOption[] = [];
  let activeOption = -1;
  const closeCities = (): void => {
    cityOptions = [];
    activeOption = -1;
    if (cityList !== undefined) {
      cityList.hidden = true;
      cityList.replaceChildren();
    }
    cityIn?.setAttribute("aria-expanded", "false");
    cityIn?.removeAttribute("aria-activedescendant");
  };
  const markActive = (i: number): void => {
    activeOption = i;
    cityList?.querySelectorAll<HTMLElement>(".city-opt").forEach((li, k) => {
      li.classList.toggle("active", k === i);
      li.setAttribute("aria-selected", String(k === i));
      if (k === i) li.scrollIntoView?.({ block: "nearest" });
    });
    if (i >= 0) cityIn?.setAttribute("aria-activedescendant", `city-opt-${i}`);
    else cityIn?.removeAttribute("aria-activedescendant");
  };
  const pickCity = (i: number): void => {
    const option = cityOptions[i];
    if (option === undefined) return;
    if (cityIn !== null) cityIn.value = "";
    closeCities();
    stationStatus("");
    handlers.onCity(option.id);
  };
  const searchCities = (): void => {
    if (cityIn === null || cityList === undefined) return;
    const query = cityIn.value.trim();
    if (query === "") {
      closeCities();
      stationStatus("");
      return;
    }
    const found = handlers.searchCities(query);
    cityOptions = found ?? [];
    activeOption = -1;
    if (found === null) {
      closeCities();
      stationStatus("city list not loaded — enter coordinates");
      return;
    }
    if (cityOptions.length === 0) {
      closeCities();
      stationStatus(`no city matches “${query}”`);
      return;
    }
    stationStatus("");
    cityList.replaceChildren(...cityOptions.map((option, i) => {
      const li = doc.createElement("li");
      li.id = `city-opt-${i}`;
      li.className = "city-opt";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      const name = doc.createElement("span");
      name.className = "n";
      name.textContent = option.name;
      const detail = doc.createElement("span");
      detail.className = "d";
      detail.textContent = option.detail;
      li.append(name, detail);
      // Keep the field focused through the press, so the keyboard stays up on a
      // phone. Focus moves on mousedown, so that is the event to cancel: WebKit
      // drops the click of a touch whose pointerdown was cancelled, and the tap
      // then picked nothing (scripts/citytap.mjs).
      li.addEventListener("mousedown", (e) => e.preventDefault());
      li.addEventListener("click", () => pickCity(i));
      return li;
    }));
    cityList.hidden = false;
    cityIn.setAttribute("aria-expanded", "true");
    cityIn.removeAttribute("aria-activedescendant");
  };
  cityIn?.addEventListener("input", searchCities);
  cityIn?.addEventListener("keydown", (e) => {
    const n = cityOptions.length;
    if (e.key === "ArrowDown" && n > 0) {
      e.preventDefault();
      markActive((activeOption + 1) % n);
    } else if (e.key === "ArrowUp" && n > 0) {
      e.preventDefault();
      markActive(activeOption <= 0 ? n - 1 : activeOption - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Enter on a typed name with nothing highlighted takes the best match.
      if (n > 0) pickCity(activeOption < 0 ? 0 : activeOption);
    } else if (e.key === "Escape" && n > 0) {
      e.preventDefault();
      closeCities();
    }
  });
  const stationStatus = (text: string): void => setText("stationStatus", text);
  /** Fills the entry and closes the bay: a station that took is no longer being entered. */
  const showStation = (station: Station): void => {
    setLocating(false);
    shownStation = station;
    if (latIn !== null) latIn.value = String(Number(station.lat.toFixed(4)));
    if (lonIn !== null) lonIn.value = String(Number(station.lon.toFixed(4)));
    setBayOpen(false);
  };
  // Read localStorage lazily, since even access to the property can throw.
  const siteStore = {
    getItem: (key: string) => win.localStorage.getItem(key),
    setItem: (key: string, value: string) => win.localStorage.setItem(key, value),
  };
  const siteName = asInput(els.siteName);
  let book: SiteBook;
  let locating = false;
  const setLocating = (pending: boolean): void => {
    locating = pending;
    els.saveSite?.toggleAttribute("disabled", locating || !book?.available);
    setText("siteNotice", locating ? "Waiting for location before saving." : book?.notice ?? "");
  };
  const describeSite = (s: Station): string =>
    `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} · ${s.tz ?? "device time"}`;
  const renderSites = (next: SiteBook): void => {
    book = next;
    setText("siteCurrent", shownStation ? `Current · ${describeSite(shownStation)}` : "");
    setLocating(locating);
    if (siteName) siteName.disabled = !book.available;
    els.siteList?.replaceChildren();
    for (const site of book.sites) {
      const row = doc.createElement("li");
      row.className = "site-row";
      const recall = doc.createElement("button");
      recall.className = "recall";
      recall.textContent = site.name;
      recall.setAttribute("aria-label", `Recall ${site.name}, ${describeSite(site.station)}`);
      const info = doc.createElement("small");
      info.textContent = describeSite(site.station);
      recall.append(info);
      recall.addEventListener("click", () => {
        handlers.onStation(site.station);
        els.station?.focus();
      });
      const remove = doc.createElement("button");
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${site.name}`);
      remove.addEventListener("click", () => {
        if (!win.confirm(`Remove “${site.name}” from saved sites on this device?`)) return;
        renderSites(book.remove(site));
        siteName?.focus();
      });
      row.append(recall, remove);
      els.siteList?.append(row);
    }
  };
  const saveCurrent = (): void => {
    if (locating || !shownStation || !siteName || !book?.available) return;
    const next = book.save(siteName.value, shownStation);
    if (next.sites.length > book.sites.length) siteName.value = "";
    renderSites(next);
  };
  els.saveSite?.addEventListener("click", saveCurrent);
  siteName?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) saveCurrent();
  });
  els.station?.addEventListener("click", () => {
    setBayOpen(!(bay?.classList.contains("open") ?? false));
  });
  const applyStation = (): void => {
    if (latIn === null || lonIn === null) return;
    const lat = parseCoordinate(latIn.value, "lat");
    const lon = parseCoordinate(lonIn.value, "lon");
    if (lat === null || lon === null) {
      stationStatus(lat === null ? "latitude must be -90..90" : "longitude must be -180..180");
      return;
    }
    stationStatus("");
    setBayOpen(false);
    // Untouched fields are the shown station, city and clock included; edited
    // ones are a typed spot, which keeps the device's clock (DEC-060).
    const same = shownStation !== null &&
      lat === Number(shownStation.lat.toFixed(4)) && lon === Number(shownStation.lon.toFixed(4));
    handlers.onStation(same && shownStation !== null ? shownStation : { lat, lon });
  };
  els.setStation?.addEventListener("click", applyStation);
  for (const input of [latIn, lonIn]) {
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyStation();
    });
  }
  els.locate?.addEventListener("click", () => handlers.onLocate());

  /* ————— drag the sun to scrub time (REQ-005); tap a ring to light it (DEC-055) —————
     The sun is asked first, so a press on the sun is always the start of a
     drag and never a ring. A press on a ring that then travels past the tap
     slop is a drag that lights nothing; only a press and release that stay
     put is a tap. Tapping the lit ring releases it.

     ONE pointer owns a gesture, from its press to its release (REQ-017). A
     second finger resting on the dial used to be read as the drag's own
     moves: every delta was then measured against a point that never went
     round, the turns could not add up, and after a full turn the day was back
     where it began — Parker's "it jumps back to the beginning". A finger that
     is not the one that pressed is now not part of the gesture at all. */
  if (dial !== null) {
    /** The pointer the gesture in progress belongs to; null between gestures. */
    let owner: number | null = null;
    /** The sun drag in progress (app/scrub.ts), and the hours already reported. */
    let drag: DragState | null = null;
    let reportedHours = 0;
    const overEarth = (p: { x: number; y: number }): boolean =>
      els.viewDay4?.hidden === false && Math.hypot(p.x, p.y) < R * FACE.earth;
    let pressedEarth = false;
    let pressedRing: string | null = null;
    let pressedAt = { x: 0, y: 0 };
    const point = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
      const rect = dial.getBoundingClientRect();
      return orientedPoint(
        (e.clientX - rect.left) * DPR - W / 2,
        (e.clientY - rect.top) * DPR - W / 2,
        top?.checked ?? midnight,
      );
    };
    const overSun = (p: { x: number; y: number }): boolean =>
      lastScene !== null && hitSun(p.x, p.y, lastScene.sun.hours, R);
    const overRing = (p: { x: number; y: number }): string | null =>
      lastScene === null ? null : ringAt(p.x, p.y, R, lastScene.rete);
    /** Keep the pointer's moves coming to the dial when it leaves it. A
     * pointer the browser has already let go of cannot be captured, and that
     * is no reason to lose the press: a touch is delivered to the element it
     * began on either way. */
    const capture = (id: number): void => {
      try {
        dial.setPointerCapture(id);
      } catch {
        /* not capturable: the gesture carries on without it */
      }
    };
    /** Every position the pointer passed through since the last event. A busy
     * frame folds several moves into one; the ones in between are what keep a
     * fast turn from being read as the short way back. */
    const samples = (e: PointerEvent): readonly PointerEvent[] => {
      const coalesced = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
      return coalesced.length > 0 ? coalesced : [e];
    };
    /** Carry the drag through these positions and report what they added.
     * One report however many positions: the app repaints on each, and the
     * sum is what matters. */
    const advance = (positions: readonly { clientX: number; clientY: number }[]): void => {
      if (drag === null) return;
      for (const position of positions) {
        const p = point(position);
        drag = moveDrag(drag, p.x, p.y, R);
      }
      const delta = drag.totalHours - reportedHours;
      if (delta === 0) return;
      reportedHours = drag.totalHours;
      handlers.onScrub(delta);
    };
    const end = (): void => {
      owner = null;
      pressedEarth = false;
      drag = null;
      pressedRing = null;
      dial.style.cursor = "default";
    };
    dial.addEventListener("pointerdown", (e) => {
      // A gesture is under way and this is another finger: not part of it. The
      // same pointer pressing again (a mouse has only one) starts afresh.
      if (owner !== null && e.pointerId !== owner) return;
      end();
      const p = point(e);
      if (overSun(p)) {
        owner = e.pointerId;
        drag = beginDrag(p.x, p.y);
        reportedHours = 0;
        capture(e.pointerId);
        dial.style.cursor = "grabbing";
        e.preventDefault();
        return;
      }
      if (overEarth(p)) {
        owner = e.pointerId;
        pressedEarth = true;
        pressedAt = p;
        capture(e.pointerId);
        return;
      }
      const name = overRing(p);
      if (name === null) return;
      owner = e.pointerId;
      pressedRing = name;
      pressedAt = p;
      capture(e.pointerId);
      e.preventDefault();
    });
    dial.addEventListener("pointermove", (e) => {
      if (owner !== null && e.pointerId !== owner) return;
      if (drag !== null) {
        advance(samples(e));
        return;
      }
      const p = point(e);
      if (pressedEarth) {
        if (!isTap(p.x - pressedAt.x, p.y - pressedAt.y, DPR)) pressedEarth = false;
      } else if (pressedRing !== null) {
        // Once a press has travelled past the slop it is a drag for good:
        // coming back to where it started does not make it a tap again.
        if (!isTap(p.x - pressedAt.x, p.y - pressedAt.y, DPR)) pressedRing = null;
      } else {
        dial.style.cursor = overSun(p) ? "grab" : (overEarth(p) || overRing(p) !== null) ? "pointer" : "default";
      }
    });
    dial.addEventListener("pointerup", (e) => {
      if (owner !== null && e.pointerId !== owner) return;
      // Where the pointer was let go is the drag's last position. A browser
      // may fold the final move into the release, and the drag would then stop
      // a step short of the finger.
      advance([e]);
      if (pressedEarth) {
        const p = point(e);
        // Open on the completed click. Opening on pointerup lets the same
        // finger's synthetic click land on the map in the new dialog.
        if (isTap(p.x - pressedAt.x, p.y - pressedAt.y, DPR)) {
          dial.addEventListener("click", openEarth, { once: true });
          dial.addEventListener("pointerdown", () => dial.removeEventListener("click", openEarth), { once: true });
        }
      }
      if (pressedRing !== null && lastScene !== null) {
        const p = point(e);
        if (isTap(p.x - pressedAt.x, p.y - pressedAt.y, DPR)) {
          // The lit ring, tapped again, is released; any other ring takes the light.
          const litNow = lastScene.rete.find((r) => r.weight === "lit")?.name ?? null;
          handlers.onLit(litNow === pressedRing ? null : pressedRing);
        }
      }
      end();
    });
    dial.addEventListener("pointercancel", (e) => {
      if (owner !== null && e.pointerId !== owner) return;
      end();
    });
  }

  /* ————— resize: the window, and the stage on its own ————— */
  win.addEventListener("resize", () => handlers.onResize());
  // The stage can change height without the window resizing (a late font,
  // the TONIGHT band growing). Re-fit, or the dial overlaps its neighbours.
  const stage = dial?.parentElement ?? null;
  if (stage !== null && typeof ResizeObserver !== "undefined") {
    let lastH = 0;
    new ResizeObserver(() => {
      const h = Math.round(stage.getBoundingClientRect().height);
      if (h === lastH) return; // ignore the resize we just caused ourselves
      lastH = h;
      // Fitting the dial can resize the observed stage. Defer that write until
      // WebKit has delivered this frame's layout notifications.
      win.requestAnimationFrame(() => handlers.onResize());
    }).observe(stage);
  }

  return { fit, paint, isFoldOpen, showStation, stationStatus, setLocating, jumpNote, clearJumpNotes, showMode, showFrozen, showTrouble, showReport, reportCopied, chartStatus, showHint };
}

/* ————— element lookup and row builders ————— */

/** Every IDS element that exists; the missing ones are warned about once. */
function lookup(doc: Document): Found {
  const found: Found = {};
  const missing: string[] = [];
  for (const role of Object.keys(IDS) as Role[]) {
    const e = doc.getElementById(IDS[role]);
    if (e === null) missing.push(IDS[role]);
    else found[role] = e;
  }
  if (missing.length > 0) {
    console.warn(`shell: missing elements, painted around: ${missing.join(", ")}`);
  }
  return found;
}

const asCanvas = (e: HTMLElement | undefined): HTMLCanvasElement | null =>
  e instanceof HTMLCanvasElement ? e : null;

const asInput = (e: HTMLElement | undefined): HTMLInputElement | null =>
  e instanceof HTMLInputElement ? e : null;

function sectionHeader(doc: Document, title: string, count: number): HTMLElement {
  const section = doc.createElement("div");
  section.className = "section";
  const t = doc.createElement("span");
  t.className = "t";
  t.textContent = title;
  const rule = doc.createElement("span");
  rule.className = "rule";
  const c = doc.createElement("span");
  c.className = "c";
  c.textContent = String(count);
  section.append(t, rule, c);
  return section;
}

/** What pressing a planet row does, for a reader who cannot see the ring
 * light (DEC-053): the row's name says "Saturn rises in 1h 48m", pressed;
 * this says pressed *what*. */
function ringDescription(name: string, opens = false): string {
  return opens
    ? `Lights ${name}'s ring on the dial and opens its details`
    : `Lights ${name}'s ring on the dial`;
}

/**
 * A line of readout as DOM (DEC-053): one `span.part` per unbreakable part,
 * a plain space between parts (the only place it may wrap), and each glyph
 * in a `span.glyph` that a screen reader speaks as a word — or, when the
 * word is already written beside it, skips. The fragment's text is the line.
 */
function lineFragment(doc: Document, line: string, spoken: boolean): DocumentFragment {
  const frag = doc.createDocumentFragment();
  lineParts(line).forEach((part, i) => {
    if (i > 0) frag.append(doc.createTextNode(" "));
    const span = doc.createElement("span");
    // A part holding a time glyph ("↑6:12a") stays whole; a worded part ("no
    // moonrise today") may wrap at its spaces, or it spills past a narrow bay.
    span.className = part.some((t) => t.kind !== "text") ? "part" : "part prose";
    for (const t of part) {
      if (t.kind === "text") {
        span.append(doc.createTextNode(t.text));
        continue;
      }
      const g = doc.createElement("span");
      g.className = "glyph";
      g.textContent = t.text;
      if (spoken) {
        g.setAttribute("role", "img");
        g.setAttribute("aria-label", t.word);
      } else {
        g.setAttribute("aria-hidden", "true");
      }
      span.append(g);
    }
    frag.append(span);
  });
  return frag;
}

/** The Mazzaroth mark beside a constellation's name: the star, and its words. */
function mazzarothMark(doc: Document): HTMLElement {
  const mz = doc.createElement("i");
  mz.className = "mz";
  mz.append(lineFragment(doc, "★", true));
  return mz;
}

/** An empty planet row that is a real button: swatch, coloured name, line. */
function planetButton(doc: Document): {
  button: HTMLButtonElement; swatch: HTMLElement; label: HTMLElement; line: HTMLElement;
} {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "lrow";
  button.setAttribute("aria-pressed", "false");
  const name = doc.createElement("span");
  name.className = "n";
  const swatch = doc.createElement("i");
  swatch.className = "sw";
  const label = doc.createElement("span");
  name.append(swatch, label);
  const line = doc.createElement("span");
  line.className = "d";
  button.append(name, line);
  return { button, swatch, label, line };
}

/** A planet row in the programme: a button that lights the planet's ring;
 * `swatch` paints its swatch as a piece of the ring (DEC-055). */
function ledgerRow(
  doc: Document, row: SceneRow, toggleLit: (name: string, lit: boolean) => void,
  swatch: (host: HTMLElement, name: string, color: string) => void,
): HTMLElement {
  const b = planetButton(doc);
  b.button.className = `lrow${row.up ? " is-up" : ""}${row.lit ? " chosen" : ""}`;
  b.button.setAttribute("aria-pressed", String(row.lit));
  b.button.dataset["planet"] = row.name;
  b.button.setAttribute("aria-description", ringDescription(row.name));
  b.label.style.color = row.color ?? "";
  swatch(b.swatch, row.name, row.color ?? "");
  b.label.textContent = row.name;
  b.line.append(lineFragment(doc, row.line, true));
  b.button.addEventListener("click", () => toggleLit(row.name, row.lit));
  return b.button;
}

/** One button of the ring key (DEC-055): the swatch over the planet's plain
 * name, a full 44px target, pressed when its ring is the lit one. */
function keyButton(doc: Document, name: string): KeySlot {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "kbtn";
  button.dataset["planet"] = name;
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-description", ringDescription(name));
  const swatch = doc.createElement("i");
  swatch.className = "sw";
  const label = doc.createElement("span");
  label.className = "kn";
  label.textContent = name;
  button.append(swatch, label);
  return { button, swatch, label };
}

/** A row of the Planets view: the button, and the details that open under it. */
/** What a jump does, for a screen reader: the button's own words are the
 * displayed day's time, so the press's meaning is said beside them, as the
 * planet rows say what lighting a ring does (DEC-053). */
export function jumpDescription(body: string, kind: JumpKind): string {
  const event =
    body === "Sun" ? (kind === "rise" ? "sunrise" : kind === "set" ? "sunset" : "noon")
    : `${body}'s ${kind === "rise" ? "rise" : kind === "set" ? "set" : "peak"}`;
  return `Moves the dial to the next ${event}`;
}

function planetRow(doc: Document, name: string, onJump: (body: JumpBody, kind: JumpKind) => void): PlanetSlot {
  const root = doc.createElement("div");
  root.className = "prow";
  const b = planetButton(doc);
  b.button.className = "lrow pbtn";
  b.button.dataset["planet"] = name;
  const detail = doc.createElement("div");
  detail.className = "pdetail";
  detail.id = `planet-detail-${name.toLowerCase()}`;
  detail.hidden = true;
  b.button.setAttribute("aria-controls", detail.id);
  b.button.setAttribute("aria-expanded", "false");
  b.button.setAttribute("aria-description", ringDescription(name, true));

  const times = doc.createElement("div");
  times.className = "ptimes";
  // Each time is the button for its jump (DEC-057, amended 2026-12-04): the
  // key word and the displayed day's time, in a keyed chip like the rail's
  // arrows, and a press goes to the planet's next event of that kind.
  const cell = (k: string, kind: JumpKind): HTMLElement => {
    const wrap = doc.createElement("button");
    wrap.className = "jump";
    wrap.dataset["jump"] = kind;
    wrap.setAttribute("aria-description", jumpDescription(name, kind));
    const key = doc.createElement("em");
    key.textContent = k;
    const val = doc.createElement("b");
    wrap.append(key, val);
    wrap.addEventListener("click", () => onJump(name as JumpBody, kind));
    times.append(wrap);
    return val;
  };
  const rise = cell("RISE", "rise");
  const peak = cell("PEAK", "peak");
  const set = cell("SET", "set");
  const jumpNote = doc.createElement("p");
  jumpNote.className = "jumpnote";
  jumpNote.setAttribute("role", "status");
  jumpNote.hidden = true;
  const where = doc.createElement("div");
  where.className = "pwhere";
  const visibility = doc.createElement("p");
  visibility.className = "pvis";
  const arcNote = doc.createElement("p");
  arcNote.className = "parc";
  detail.append(times, jumpNote, where, visibility, arcNote);
  const photo = planetPhoto(doc, name);
  if (photo !== null) detail.append(photo.figure);
  root.append(b.button, detail);
  return {
    root, button: b.button, swatch: b.swatch, label: b.label, line: b.line,
    detail, rise, peak, set, jumpNote, where, visibility, arcNote, photo,
  };
}

/**
 * The reference photo under a planet's details (WI-033): a colour band in
 * the planet's own token, the picture, then one caption line that says it is
 * a NASA reference photo and not the sky tonight, with the credit linking to
 * NASA's page in a new tab. Text reaches the DOM through `textContent` only.
 */
function planetPhoto(doc: Document, name: string): PhotoSlot | null {
  const photo = photoFor(name);
  if (photo === null) return null;
  const words = photoCaption(photo);
  const figure = doc.createElement("figure");
  figure.className = "pphoto";
  const band = doc.createElement("span");
  band.className = "pband";
  band.setAttribute("aria-hidden", "true");
  const img = doc.createElement("img");
  img.className = "pimg";
  img.width = photo.width; // no `src` yet: it is set the first time the row opens on screen
  img.height = photo.height;
  img.alt = photoAlt(photo);
  img.decoding = "async";
  // A photo that cannot load leaves no broken-image box: the figure steps aside
  // and the row keeps its times and words. The drivers assert it did load.
  img.addEventListener("error", () => { figure.hidden = true; });
  const caption = doc.createElement("figcaption");
  caption.className = "pcap";
  const notice = doc.createElement("span");
  notice.className = "pnotice";
  notice.textContent = words.notice;
  const title = doc.createElement("span");
  title.className = "ptitle";
  title.textContent = words.title;
  const credit = doc.createElement("a");
  credit.className = "pcredit";
  credit.href = photo.creditUrl;
  credit.target = "_blank";
  credit.rel = "noopener noreferrer";
  credit.textContent = photo.credit;
  title.append(credit);
  caption.append(notice, title);
  figure.append(band, img, caption);
  return { figure, band, img, src: photo.src };
}

/** A constellation row in the Constellations view: a real button that opens its chart. */
function skyButton(doc: Document, row: SceneRow, onChart: (name: string) => void): HTMLElement {
  const b = doc.createElement("button");
  b.type = "button";
  b.className = `crow${row.up ? " is-up" : ""}${row.lit ? " chosen" : ""}`;
  b.setAttribute("aria-pressed", String(row.lit));
  b.dataset["constellation"] = row.name;
  const name = doc.createElement("span");
  name.className = "n";
  name.textContent = row.name;
  if (row.starred) name.append(mazzarothMark(doc));
  const line = doc.createElement("span");
  line.className = "d";
  line.append(lineFragment(doc, row.line, true));
  b.append(name, line);
  b.addEventListener("click", () => onChart(row.name));
  return b;
}

/** A constellation row in the columns, starred when Mazzaroth. */
function columnRow(doc: Document, row: SceneRow): HTMLElement {
  const root = doc.createElement("div");
  root.className = `crow${row.up ? " is-up" : ""}`;
  const name = doc.createElement("span");
  name.className = "n";
  name.textContent = row.name;
  if (row.starred) name.append(mazzarothMark(doc));
  const line = doc.createElement("span");
  line.className = "d";
  line.append(lineFragment(doc, row.line, true));
  root.append(name, line);
  return root;
}
