/**
 * THE SCENE — the second seam (SEAM-003), beside frame() (SEAM-001).
 *
 * One call per displayed instant returns everything the page needs, in the
 * page's own units, already worded. On the far side of this seam: astronomy,
 * milliseconds, time zones, day-anchoring, caching, ring order, honest
 * weight, the season search, the verse of the day, the spoken transcript. On
 * the near side: painters that draw what they are handed, and a shell that
 * binds DOM elements and input. Neither side may reach across.
 *
 * Why it exists (DEC-037): the shell had become the place where four caches,
 * two unit conversions and two data shapes met. Every new view meant editing
 * it. Now a view is a painter of one slice of the Scene, and the Rust engine
 * swap (DEC-002) has one more contract it must honour and nothing else.
 *
 * Units and conventions — binding for every field below:
 *   - "Hours" are dial hours of the viewer's civil day, 0..24, noon at the
 *     top (clockface.ts). A painter turns hours into an angle with
 *     hourToAngle() and never sees a timestamp.
 *   - "Fraction" is a fraction of R, the band's face radius. Fixed geometry
 *     (band, earth, numerals) stays in clockface.FACE; the Scene carries only
 *     the fractions that the design moves (ring radii, the moon's orbit).
 *   - Strings are final: formatted, cased, and in the page's voice. The shell
 *     sets textContent and nothing more.
 *   - null means "the sky gives no such event here" (polar day and night,
 *     the monthly day with no moonrise). It is never an error.
 *
 * Errors are defined out of existence: scene() never throws. An unknown lit
 * name lights nothing; a station off the map is clamped by the engine; a
 * missing event is null and the painter draws nothing for it.
 *
 * Memoisation lives inside: day-anchored values (sun day, moon day, planet
 * days, seasons, passion hours) by local date and station; the board by
 * minute; the frame by second. Callers call once per tick and keep nothing.
 */
import type { Station } from "./location";
export { GLANCE_ROWS, MOVEMENTS } from "./scene-consts";
import { frame, type FrameState } from "../engine/frame";
import { useZone } from "../engine/civil";
import { sceneBand, sceneEarth, sceneLight, sceneMarks, sceneMoon, sceneSun } from "./scene-core";
import { sceneGauges, sceneConstellation, scenePlanets, sceneReadouts, sceneRete, sceneSpoken, sceneTonight } from "./scene-plinth";

/* ————————————————————————————— request ————————————————————————————— */

export interface SceneOrbit {
  /** Marker centre in a 400-unit square, viewed from ecliptic north. */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly number: string;
  readonly name: string;
  readonly reading: string;
}

export interface SceneRequest {
  readonly showOrbits?: boolean;
  /** The instant the instrument shows (real now + travel offset). */
  readonly displayedUnixMillis: number;
  /** The real present, for the gnomon and the verse of the day. */
  readonly nowUnixMillis: number;
  readonly station: Station;
  /** What to call the station — "Fort Worth", "12 mi NW of Fort Worth" —
   * named by the bundled city list (DEC-060). Absent until the list has
   * loaded, when the coordinates stand in. */
  readonly stationName?: string;
  /** The ring the viewer tapped, or null for honest weights all round. */
  readonly lit: string | null;
  /** The constellation the viewer chose in the Constellations view, or null. */
  readonly chart: string | null;
}

/* ————————————————————————————— the light ————————————————————————————— */

/** The page follows the sun (DEC-010): field colours, star visibility, the
 * lapis ground under the dial, the axis's luminosity, the sun's own colour. */
export interface SceneLight {
  readonly field: string;
  readonly deep: string;
  /** 0..1 star visibility; the firmament redraws when this moves by ≥ 0.5°-bucket. */
  readonly stars: number;
  /** 0..1 warm glow at the foot of the page at dawn and dusk. */
  readonly horizonGlow: number;
  /** 0..1 presence of the lapis medallion beneath the dial (ground.ts). */
  readonly ground: number;
  /** 0..1 luminosity of the axis (Col 1:17): plain by day, light by night. */
  readonly axis: number;
  readonly sunColor: string;
  /** Key that changes only when the light meaningfully changes; the shell
   * uses it to decide whether the firmament must redraw. */
  readonly key: string;
}

/* ————————————————————————————— the dial ————————————————————————————— */

/** The band: day, night, the two twilights, the darkened hours, solar noon. */
export interface SceneBand {
  /** Next sunrise / sunset on the dial; null in polar day or night. */
  readonly riseHours: number | null;
  readonly setHours: number | null;
  /** The sixth hour to the ninth (Mark 15:33), reckoned seasonally (DEC-024). */
  readonly passion: { readonly fromHours: number; readonly toHours: number } | null;
  /** Solar noon, which is the sixth hour; the gold diamond on the rim. */
  readonly noonHours: number | null;
}

export interface SceneSun {
  readonly hours: number;
  readonly color: string;
}

/** Both needles have their own reference line. Angles are clockwise in degrees. */
export interface SceneGauge {
  readonly name: string;
  readonly fromNorth: number;
  readonly fromHorizon: number;
  readonly reading: string;
}

export interface SceneMoon {
  readonly hours: number;
  readonly phaseAngleDeg: number;
  /** Lit area of the disc, 0..1, straight from the engine. The disc draws this. */
  readonly illuminatedFraction: number;
  /** Direction of the illuminated limb clockwise from screen right, zenith up. */
  readonly brightLimbRad: number;
  /** True while the moon is growing. */
  readonly waxing: boolean;
  /** Orbit radius as a fraction of R. */
  readonly orbit: number;
  /** Today's up-arc, rise to the following set; null on the no-moonrise day. */
  readonly upArc: { readonly riseHours: number; readonly setHours: number } | null;
}

export interface EarthPoint {
  readonly lat: number;
  readonly lon: number;
}
export interface SceneEarth {
  readonly station: EarthPoint;
  readonly overhead: EarthPoint;
  /** Where the sun stands on the dial; the night hemisphere faces away. */
  readonly sunHours: number;
}

/** How a ring is drawn. "lit" is the tapped one; "bright" is up after dark;
 * "faint" is a daytime object; "dim" is every other ring while one is lit. */
export type RingWeight = "lit" | "bright" | "faint" | "dim";

/** One planet ring on the rete, outside the band (DEC-036). */
export interface SceneRing {
  readonly name: string;
  readonly color: string;
  /** Radius as a fraction of R; Mercury nearest the band, Saturn farthest. */
  readonly radius: number;
  readonly riseHours: number;
  readonly setHours: number;
  /** The peak (culmination), or null when it falls outside the up-window. */
  readonly peakHours: number | null;
  readonly weight: RingWeight;
}

/** The gnomon: the hour the viewer is actually living in (DEC-020). */
export interface SceneMarks {
  readonly nowHours: number;
  /** True once the instrument has been scrubbed away from the present. */
  readonly travelled: boolean;
}

/* ————————————————————————————— the plinth ————————————————————————————— */

/** Every string the header and plinth show. Empty string means "show
 * nothing" — the shell hides empty elements by CSS, never by logic. */
export interface SceneReadouts {
  readonly verse: string;
  readonly verseRef: string;
  /** The date and time the instrument is showing, above the hero (REQ-017):
   * "Sat Nov 14 · 3:10 pm" while it follows the present; with the seconds,
   * "Fri Oct 2 · 9:07:25 pm", once it has been moved, and with the year when
   * that is not the present one. Never empty: the date is on the page whether
   * or not anything has been travelled. */
  readonly when: string;
  /** "Sunset in" / "Sunrise in" / "Polar day or night". */
  readonly heroKind: string;
  /** "2h 37m", or "" when there is no next event. */
  readonly heroValue: string;
  /** When that event falls, beside the countdown: "at 4:52 pm", or with its
   * date when it is not the displayed one, "at 6:41 am Sun Nov 15". "" when
   * there is no next event. The same instant the countdown counts to. */
  readonly heroAt: string;
  /** "readouts in CDT — …" when the device clock is not the station's; with a
   * picked city (DEC-060), "readouts on Tokyo time (Asia/Tokyo) — 15h ahead
   * of this device" when that clock is not the device's; else "". */
  readonly zoneNote: string;
  /** Observing details at the displayed instant and on its local calendar date. */
  readonly sunBearing: string;
  readonly moonBearing: string;
  readonly twilight: string;
  readonly sunRise: string;
  readonly sunSet: string;
  readonly moonPhase: string;
  /** The moon's rise and set for the displayed calendar day, in the sun's own
   * shape so the two bays read alike (REQ-017): "↑6:12 am" and "↓9:40 pm",
   * the set carrying its weekday when it falls on another date ("↓4:35 am
   * Thu"). A day without one says so in words: "no moonrise today" — with
   * that day's own moonset beneath it, which exists — "no moonset today",
   * or "no moonset for two days" when the moon rises and stays up. */
  readonly moonRise: string;
  readonly moonSet: string;
  /** The station as shown on its toggle: "Fort Worth", "12 mi NW of Fort
   * Worth", or "40.0°N 74.0°W" when no city is near or the list is not in. */
  readonly station: string;
  /** The station in full for a screen reader and a tooltip: name, coordinates
   * and the clock in use. */
  readonly stationLabel: string;
  readonly clock: string;
  /** The clock's short name: the device's, or the picked city's ("GMT+9"). */
  readonly zone: string;
  /** The displayed instant in the dialect of the browser's own date-and-time
   * field, "2026-11-14T15:10:25" (app/timeentry.ts). The shell writes it into
   * the field and hands back whatever the viewer leaves there; it never reads
   * it as a time. */
  readonly entryValue: string;
  /** "The sixth hour to the ninth · 11:55 am–3:10 pm" only while it passes. */
  readonly passion: string;
  /** The lit ring, echoed in words under the dial (DEC-055): "Jupiter · up
   * until 4:35 am", "Mars · up from 11:20 pm until 9:05 am", or "Mercury ·
   * no ring today" when the lit planet has no arc on this date. "" when
   * nothing is lit, and the line shows nothing. Built from the same
   * day-anchored rise and set as the arc and the transcript's sentence. */
  readonly ringEcho: string;
}

/** One row of the ledger, glance or programme. */
export interface SceneRow {
  readonly name: string;
  readonly line: string;
  readonly up: boolean;
  /** Ring colour for a planet; null for a constellation. */
  readonly color: string | null;
  /** True for the tapped planet's row, or the chosen constellation's. */
  readonly lit: boolean;
  /** Mazzaroth: a constellation of the sun's path (Job 38:32). */
  readonly starred: boolean;
}

export interface SceneMovement {
  readonly title: string;
  readonly rows: readonly SceneRow[];
}

/**
 * One of the five wandering stars, worded for the Planets view (REQ-014).
 * Always present — a planet without a ring on the rete keeps its row and
 * says why the arc is absent. Every string is final.
 */
export interface ScenePlanet {
  readonly name: string;
  readonly color: string;
  /** Above the horizon at the displayed instant. */
  readonly up: boolean;
  /** True for the tapped planet; its ring is the lit one. */
  readonly lit: boolean;
  /** The row's own line, as the ledger words it: "sets in 3h 40m · 23° SE ⋆11:40p". */
  readonly line: string;
  /** Rise, peak and set of the displayed calendar day: "↑7:12 pm", "⋆11:40 pm",
   * "↓4:05 am Thu"; "—" when the day has none. */
  readonly rise: string;
  readonly peak: string;
  readonly set: string;
  /** "23° up, southeast"; "" while it is below the horizon. */
  readonly where: string;
  /** One honest sentence: whether it can be seen now, and if not, when. */
  readonly visibility: string;
  /** "" while its ring is drawn; otherwise why there is no arc on this date. */
  readonly arcNote: string;
}

/**
 * The chosen constellation, worded for the Constellations view (REQ-015):
 * where it stands in the viewer's sky at the shared place and time, and an
 * honest word on whether it can be seen. The chart itself is content
 * (app/charts.ts), loaded on demand; the Scene never carries star data.
 */
export interface SceneConstellation {
  readonly name: string;
  /** The star the position describes: "tracked by Rigel". */
  readonly tracked: string;
  /** "Up now · sets in 3h 40m" / "Rises in 2h 14m" / "Up all night" / "Never rises from this station". */
  readonly status: string;
  /** "34° up, southeast"; "" while below the horizon. */
  readonly where: string;
  /** One honest sentence on seeing it now. */
  readonly visibility: string;
  /** The Mazzaroth footnote for one of the twelve; else "". */
  readonly note: string;
  readonly starred: boolean;
}

export interface SceneTonight {
  /** "visible after dark" until the sky is dark enough; else "". */
  readonly note: string;
  /** The three headliners: the lit planet, then favourites, then the sky. */
  readonly glance: readonly SceneRow[];
  /** The fold: The Wandering Stars, Up Now, Still to Rise. */
  readonly programme: readonly SceneMovement[];
  readonly footnote: string;
}

/* ————————————————————————————— the whole ————————————————————————————— */

export interface Scene {
  readonly light: SceneLight;
  readonly band: SceneBand;
  readonly sun: SceneSun;
  readonly moon: SceneMoon;
  readonly earth: SceneEarth;
  readonly orbits: readonly SceneOrbit[];
  /** In ring order, Mercury first. A planet without a rise and set that day is absent. */
  readonly rete: readonly SceneRing[];
  readonly marks: SceneMarks;
  readonly readouts: SceneReadouts;
  readonly tonight: SceneTonight;
  /** Sun and Moon, plus the five planets when positions are available (DEC-067). */
  readonly gauges: readonly SceneGauge[];
  /** The five wandering stars in ring order, always all five (REQ-014). */
  readonly planets: readonly ScenePlanet[];
  /** The chosen constellation, or null when none is chosen or it is unknown. */
  readonly constellation: SceneConstellation | null;
  /** The dial in one plain paragraph, for aria-describedby (DEC-029). */
  readonly spoken: string;
}

/** North above the ecliptic, zero to the right, prograde counterclockwise. */
export function diagram(orbits: FrameState["orbits"]): SceneOrbit[] {
  return orbits.map(({ name, longitude, distanceAU }, index) => {
    const radius = 30 + 22 * index;
    const angle = longitude * Math.PI / 180;
    return {
      name, radius, number: String(index + 1),
      x: 200 + radius * Math.cos(angle), y: 200 - radius * Math.sin(angle),
      reading: name + " · " + (Number(longitude.toFixed(1)) % 360).toFixed(1) + "° · " + distanceAU.toFixed(2) + " AU",
    };
  });
}

/**
 * The only entry point. Pure with respect to its arguments; memoised inside.
 * Never throws.
 *
 * Composition: one engine frame per displayed second and station, handed to
 * the two halves of the scene — the core (light and dial) and the plinth
 * (rete, readouts, tonight, transcript). Each half keeps its own day-anchored
 * memos; this function keeps only the frame.
 */
export function scene(request: SceneRequest): Scene {
  // Every local reading below is on the station's clock: a picked city's
  // zone, or the device's own (DEC-060). Set from the request, so the scene
  // stays a function of its arguments.
  useZone(request.station.tz);
  const f = frameFor(request);
  const input = { frame: f, request };
  return {
    light: sceneLight(input),
    band: sceneBand(input),
    sun: sceneSun(input),
    moon: sceneMoon(input),
    earth: sceneEarth(input),
    orbits: diagram(f.orbits),
    rete: sceneRete(input),
    marks: sceneMarks(input),
    readouts: sceneReadouts(input),
    tonight: sceneTonight(input),
    gauges: sceneGauges(input),
    planets: scenePlanets(input),
    constellation: sceneConstellation(input),
    spoken: sceneSpoken(input),
  };
}

let frameKey = "";
let frameMemo: FrameState | null = null;

/** The engine frame for the displayed second at this station, memoised. */
function frameFor(request: SceneRequest): FrameState {
  const key = `${Math.floor(request.displayedUnixMillis / 1000)}|${request.station.lat}|${request.station.lon}|${!!request.showOrbits}`;
  if (frameMemo === null || key !== frameKey) {
    frameKey = key;
    frameMemo = frame(request.displayedUnixMillis, request.station.lat, request.station.lon, request.showOrbits);
  }
  return frameMemo;
}
