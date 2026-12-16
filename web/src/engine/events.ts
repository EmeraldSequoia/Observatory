/**
 * The next rise, peak or set — for the jumps on the sun bay and on a planet's
 * open row (DEC-057, amended 2026-12-04).
 *
 * The readouts beside these jumps are anchored to the displayed day (REQ-008:
 * held steady for the day you are looking at). A jump is not: it goes to the
 * first event of its kind strictly after the displayed instant, so pressing it
 * again moves on to the one after. That is the whole difference from the
 * readouts, and it is why this is its own small module rather than another
 * reading of `planets.ts`.
 *
 * "Peak" is the upper transit — the body crossing the meridian, its highest
 * point of the day — and it counts only when the body is above the horizon
 * there. A transit below the horizon is a fact of geometry, not a moment
 * anyone can look up at, and a jump that landed on one would show an empty
 * sky under a word that promised the planet at its best.
 */
import { Body, Observer, SearchHourAngle, SearchRiseSet } from "astronomy-engine";

export type HorizonEventKind = "rise" | "peak" | "set";

/** The bodies a jump can name: the app speaks in names, the engine in `Body`. */
export type EventBody = "Sun" | "Moon" | "Mercury" | "Venus" | "Mars" | "Jupiter" | "Saturn";

const BODIES: Readonly<Record<EventBody, Body>> = {
  Sun: Body.Sun,
  Moon: Body.Moon,
  Mercury: Body.Mercury,
  Venus: Body.Venus,
  Mars: Body.Mars,
  Jupiter: Body.Jupiter,
  Saturn: Body.Saturn,
};

/**
 * How far ahead a jump looks. A year is the longest gap the sun can leave
 * anywhere on Earth (the poles see one sunrise and one sunset a year), so the
 * sun always finds its event; a planet can stay below — or above — a polar
 * horizon for years, and then there is honestly no event to go to.
 */
export const JUMP_WINDOW_DAYS = 366;

/**
 * How far past the start the search begins. A jump leaves the clock on the
 * event's instant, and the engine finds events to well under a second, so a
 * second press must start clear of the first one's answer or it would find it
 * again. One second clears that and cannot skip an event: the same body's
 * rises are hours apart. (The same nudge as `quarters.ts`, for the same reason.)
 */
const NUDGE_MILLIS = 1000;

const DAY_MILLIS = 86400000;

/**
 * The first rise, peak or set of `body` strictly after `unixMillis`, seen from
 * the station, as unix milliseconds; null when there is none within
 * `JUMP_WINDOW_DAYS`.
 */
export function nextHorizonEvent(
  body: Body,
  kind: HorizonEventKind,
  lat: number,
  lon: number,
  unixMillis: number,
): number | null {
  const observer = new Observer(lat, lon, 0);
  const start = new Date(unixMillis + NUDGE_MILLIS);
  if (kind !== "peak") {
    const hit = SearchRiseSet(body, observer, kind === "rise" ? +1 : -1, start, JUMP_WINDOW_DAYS);
    return hit === null ? null : hit.date.getTime();
  }
  const limit = start.getTime() + JUMP_WINDOW_DAYS * DAY_MILLIS;
  let from = start;
  for (;;) {
    const transit = SearchHourAngle(body, observer, 0, from, +1);
    const at = transit.time.date.getTime();
    if (at > limit) return null;
    // The engine's altitude here carries its "normal" refraction, the same
    // horizon its rise and set are found against, so a body that rises is a
    // body whose peak counts.
    if (transit.hor.altitude > 0) return at;
    from = new Date(at + NUDGE_MILLIS);
  }
}

/** `nextHorizonEvent` by name, so nothing outside the engine imports `Body`. */
export function nextEventOf(
  name: EventBody,
  kind: HorizonEventKind,
  lat: number,
  lon: number,
  unixMillis: number,
): number | null {
  return nextHorizonEvent(BODIES[name], kind, lat, lon, unixMillis);
}
