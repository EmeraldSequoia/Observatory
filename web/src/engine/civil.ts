/**
 * Civil time: the calendar and clock a reader is shown (DEC-060).
 *
 * The engine works in absolute UTC. Every *local* reading — "what date is it",
 * "what hour", "when is midnight" — goes through this module, so the whole
 * page agrees on one clock. That clock is the device's own until a city is
 * picked; then it is that city's IANA zone, read through `Intl` with
 * `timeZone` (no new packages, and the browser ships the tz database).
 *
 * With no zone set, every function here is exactly the native `Date` local
 * reading it replaced, so a visitor who never picks a city sees no change.
 */

/** A wall-clock reading, shaped like the `Date` local getters it replaces. */
export interface Civil {
  /** Astronomical year (1 BCE is 0), as `Date#getFullYear`. */
  readonly year: number;
  /** 0–11, as `Date#getMonth`. */
  readonly month: number;
  /** 1–31, as `Date#getDate`. */
  readonly day: number;
  /** 0 = Sunday, as `Date#getDay`. */
  readonly weekday: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;
}

/** The zone in use; undefined means the device's own. */
let active: string | undefined;

/** True when `tz` is an IANA zone this browser knows. */
export function isKnownZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Use `tz` for every local reading from now on; null/undefined = the device's. */
export function useZone(tz: string | null | undefined): void {
  active = tz === null || tz === undefined || tz === "" || !isKnownZone(tz) ? undefined : tz;
}

/** The IANA zone in use, or undefined while it is the device's own. */
export function activeZone(): string | undefined {
  return active;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (f === undefined) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(tz, f);
  }
  return f;
}

const WEEKDAY_INDEX: Readonly<Record<string, number>> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

/** The wall clock in `tz` at `unixMillis`. Exported for tests. */
export function civilIn(tz: string, unixMillis: number): Civil {
  const parts = partsFormatter(tz).formatToParts(new Date(unixMillis));
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  const era = get("era");
  const yearOfEra = Number(get("year"));
  const hour = Number(get("hour"));
  return {
    // Intl names 1 BCE "1 BC"; the Date convention calls it year 0.
    year: era === "BC" || era === "B" ? 1 - yearOfEra : yearOfEra,
    month: Number(get("month")) - 1,
    day: Number(get("day")),
    weekday: WEEKDAY_INDEX[get("weekday")] ?? 0,
    // Some engines spell midnight "24" even under h23.
    hour: hour === 24 ? 0 : hour,
    minute: Number(get("minute")),
    second: Number(get("second")),
    millisecond: ((unixMillis % 1000) + 1000) % 1000,
  };
}

let lastKey = "";
let lastCivil: Civil | null = null;

/** The wall clock at `unixMillis` in the zone in use. */
export function civil(unixMillis: number): Civil {
  if (active === undefined) {
    const d = new Date(unixMillis);
    return {
      year: d.getFullYear(),
      month: d.getMonth(),
      day: d.getDate(),
      weekday: d.getDay(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
      millisecond: d.getMilliseconds(),
    };
  }
  // A tick formats the same instant many times over: remember the last one.
  const key = `${active}|${unixMillis}`;
  if (key !== lastKey || lastCivil === null) {
    lastKey = key;
    lastCivil = civilIn(active, unixMillis);
  }
  return lastCivil;
}

/** UTC fields → instant, normalising overflow, and safe for years 0–99
 * (which `Date.UTC` would quietly move to the 1900s). */
function utcFrom(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number): number {
  const x = new Date(0);
  x.setUTCFullYear(y, mo, d);
  x.setUTCHours(h, mi, s, ms);
  return x.getTime();
}

/** `tz`'s offset from UTC at an instant, in milliseconds (east positive). */
export function offsetMillisIn(tz: string, unixMillis: number): number {
  const c = civilIn(tz, unixMillis);
  return utcFrom(c.year, c.month, c.day, c.hour, c.minute, c.second, c.millisecond) - unixMillis;
}

const DAY_MS = 86_400_000;

/**
 * The instant a wall-clock reading in `tz` means — `new Date(y, m, d, …)`, but
 * in that zone. Overflowing fields roll over as the constructor's do (day 32
 * is the 1st of the next month). A reading the clocks skip (2:30 am the night
 * they go forward) lands where `Date` puts it, an hour on; a reading that
 * happens twice (1:30 am the night they go back) is the first of the two.
 */
export function instantIn(
  tz: string, y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0,
): number {
  const wall = utcFrom(y, mo, d, h, mi, s, ms);
  const before = offsetMillisIn(tz, wall - DAY_MS);
  const after = offsetMillisIn(tz, wall + DAY_MS);
  const fits = [before, after]
    .map((o) => wall - o)
    .filter((t) => offsetMillisIn(tz, t) === wall - t);
  // Both fit across a fall-back hour: the earlier instant is the first reading.
  if (fits.length > 0) return Math.min(...fits);
  // Neither fits: a skipped reading. The pre-transition offset carries it
  // forward by the gap, as the Date constructor does.
  return wall - before;
}

/**
 * Device-local fields → instant: the `Date` constructor, except for years
 * 0–99, which it would quietly move to the 1900s. Those are set again by
 * `setFullYear` and `setHours`, which take the year as written and roll
 * overflowing fields over just as the constructor does.
 */
function deviceInstant(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number): number {
  const x = new Date(y, mo, d, h, mi, s, ms);
  if (y >= 0 && y < 100) {
    x.setFullYear(y, mo, d);
    x.setHours(h, mi, s, ms);
  }
  return x.getTime();
}

/** The instant of a wall-clock reading in the zone in use. */
export function civilInstant(y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0): number {
  return active === undefined
    ? deviceInstant(y, mo, d, h, mi, s, ms)
    : instantIn(active, y, mo, d, h, mi, s, ms);
}

/** "2026-12-04": the calendar day an instant falls on, for memo keys. */
export function civilDayKey(unixMillis: number): string {
  const c = civil(unixMillis);
  return `${c.year}-${c.month + 1}-${c.day}|${active ?? ""}`;
}

/** The zone's own short name at an instant: "CST", "GMT+9". */
export function zoneShortName(unixMillis: number, tz = active, locale = "en-GB"): string {
  const parts = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    timeZoneName: "short",
    ...(tz === undefined ? {} : { timeZone: tz }),
  }).formatToParts(new Date(unixMillis));
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** The zone in use's offset from UTC at an instant, in hours (east positive). */
export function civilOffsetHours(unixMillis: number): number {
  return active === undefined
    ? -new Date(unixMillis).getTimezoneOffset() / 60
    : offsetMillisIn(active, unixMillis) / 3_600_000;
}
