/**
 * The city file: its format, the check it must pass, and fetching it (DEC-060).
 *
 * The list is data, not code: `public/cities/cities.json`, built by
 * `web/scripts/build-cities.mjs` (GeoNames via Emerald, CC BY 4.0) and served
 * from the app's own origin like the chart files. No other service is asked.
 *
 * Nothing in the file is trusted until `parseCities` has passed all of it:
 * every count, length, index and coordinate is bounded, an unknown field is a
 * failure, and one bad row or unsupported zone rejects the file rather than leaving a list
 * with holes in it. A caller gets the complete list or null — and with null
 * the app carries on by coordinates (app/cities.ts `placeName`).
 *
 * Format 1:
 *   zones      IANA zone names
 *   countries  two-letter country codes
 *   areas      "region|country-index|zone-index" — a first-level region (may
 *              be empty) with the country and clock its cities share
 *   cities     "name|ascii|area-index|lat*100|lon*100", most populous first;
 *              `ascii` is GeoNames' plain spelling, empty when folding the
 *              name already gives it
 */

import { isKnownZone } from "../engine/civil";
import type { CityEntry } from "./cities";

/** Where the file is served, relative to the page. */
export const CITY_FILE = "cities/cities.json";

const FORMAT = 1;
const KEYS = ["areas", "cities", "countries", "format", "source", "zones"];

/* Bounds. The shipped file is about 400 KB with 284 zones, 188 countries,
 * 2,128 areas and 12,109 cities; each limit leaves room to grow and no more. */
export const MAX_FILE_CHARS = 2_000_000;
const MAX_ZONES = 1_000;
const MAX_COUNTRIES = 400;
const MAX_AREAS = 20_000;
const MAX_CITIES = 100_000;
const MAX_TEXT = 80;
const MAX_NOTE = 600;

const ZONE_PART = /^[A-Za-z0-9_+-]{1,32}$/;
const MAX_ZONE_PARTS = 4;
const COUNTRY = /^[A-Z]{2}$/;
const INDEX = /^\d{1,6}$/;
const HUNDREDTHS = /^-?\d{1,5}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

/** An array of strings no longer than `max` entries, or null. */
function strings(value: unknown, max: number): readonly string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  return value.every((v) => typeof v === "string") ? (value as string[]) : null;
}

/** Display text: bounded, and free of control characters. */
function isText(value: string): boolean {
  return value.length <= MAX_TEXT && !CONTROL.test(value);
}

/** Shaped like an IANA zone name: a few plain words joined by slashes. */
function isZone(value: string): boolean {
  const parts = value.split("/", MAX_ZONE_PARTS + 1);
  return parts.length <= MAX_ZONE_PARTS && parts.every((part) => ZONE_PART.test(part));
}

/** A decimal index below `size`, or -1. */
function indexBelow(text: string, size: number): number {
  if (!INDEX.test(text)) return -1;
  const i = Number(text);
  return i < size ? i : -1;
}

/** Hundredths of a degree within ±`limit` degrees, as degrees; else NaN. */
function degrees(text: string, limit: number): number {
  if (!HUNDREDTHS.test(text)) return NaN;
  const hundredths = Number(text);
  return Math.abs(hundredths) <= limit * 100 ? hundredths / 100 : NaN;
}

/**
 * The cities in a parsed city file, in the file's order; null unless every
 * part is well formed and this runtime supports every zone. The input
 * is whatever JSON.parse returned.
 */
export function parseCities(raw: unknown): CityEntry[] | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const file = raw as Record<string, unknown>;
  const keys = Object.keys(file).sort();
  if (keys.length !== KEYS.length || keys.some((k, i) => k !== KEYS[i])) return null;
  if (file["format"] !== FORMAT) return null;
  const note = file["source"];
  if (typeof note !== "string" || note.length > MAX_NOTE) return null;

  const zones = strings(file["zones"], MAX_ZONES);
  const countries = strings(file["countries"], MAX_COUNTRIES);
  const areaRows = strings(file["areas"], MAX_AREAS);
  const cityRows = strings(file["cities"], MAX_CITIES);
  if (zones === null || countries === null || areaRows === null || cityRows === null) return null;
  if (!zones.every(isZone) || !countries.every((c) => COUNTRY.test(c))) return null;

  // The browser may lack even a well-formed zone. Reject it before search
  // tries to format a result with a clock this runtime cannot construct.
  for (const zone of new Set(zones)) if (!isKnownZone(zone)) return null;

  const areas: { readonly region: string; readonly country: string; readonly tz: string }[] = [];
  for (const row of areaRows) {
    const parts = row.split("|");
    if (parts.length !== 3) return null;
    const [region, c, z] = parts as [string, string, string];
    const country = countries[indexBelow(c, countries.length)];
    const tz = zones[indexBelow(z, zones.length)];
    if (!isText(region) || country === undefined || tz === undefined) return null;
    areas.push({ region, country, tz });
  }

  const cities: CityEntry[] = [];
  for (const row of cityRows) {
    const parts = row.split("|");
    if (parts.length !== 5) return null;
    const [name, ascii, a, latText, lonText] = parts as [string, string, string, string, string];
    const area = areas[indexBelow(a, areas.length)];
    const lat = degrees(latText, 90);
    const lon = degrees(lonText, 180);
    if (name === "" || !isText(name) || !isText(ascii) || area === undefined) return null;
    if (Number.isNaN(lat) || Number.isNaN(lon)) return null;
    cities.push({ name, ascii, region: area.region, country: area.country, lat, lon, tz: area.tz });
  }
  return cities;
}

/**
 * Fetch and check the city file. Resolves to the full list, or to null when
 * it cannot be had — offline, a failed or oversized response, text that is
 * not JSON, or a file `parseCities` refuses. Never rejects.
 */
export async function loadCities(
  url: string = CITY_FILE,
  get: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<CityEntry[] | null> {
  try {
    const res = await get(url);
    if (!res.ok) return null;
    // A length the server declares is checked before the body is read at all.
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > MAX_FILE_CHARS) return null;
    const body = await res.text();
    if (body.length > MAX_FILE_CHARS) return null;
    return parseCities(JSON.parse(body) as unknown);
  } catch {
    return null;
  }
}
