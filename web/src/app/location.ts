/**
 * REQ-006 — station (observer location) entry and persistence.
 *
 * Fixes the legacy locale bug by design (FlipsideViewController.mm:289-293
 * used `floatValue`, so European "48,8" parsed as 48.0 and out-of-range
 * values were silently clamped): comma decimals are accepted, invalid or
 * out-of-range input is REJECTED (returns null) so the UI can say so.
 */

import { isKnownZone } from "../engine/civil";

export interface Station {
  readonly lat: number;
  readonly lon: number;
  /** The IANA zone of a city picked from the list (DEC-060); absent for a
   * typed or located spot, which keeps the device's clock. */
  readonly tz?: string;
  /** That city's full name, "Fort Worth, Texas, US"; present only with `tz`. */
  readonly city?: string;
}

export const DEFAULT_STATION: Station = { lat: 40.0, lon: -74.0 };

const RANGE = { lat: 90, lon: 180 } as const;

/** Parse one coordinate; locale-tolerant; null = invalid (caller shows error). */
export function parseCoordinate(input: string, kind: "lat" | "lon"): number | null {
  const cleaned = input.trim().replace(",", ".");
  if (cleaned === "" || !/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  if (Math.abs(value) > RANGE[kind]) return null;
  return value;
}

const STORAGE_KEY = "day4-observatory.station";

/** A stored city is kept only when both halves are sound and the browser
 * still knows its zone; otherwise the spot stands alone, on the device clock. */
function cityPart(parsed: object): Pick<Station, "tz" | "city"> {
  const { tz, city } = parsed as { tz?: unknown; city?: unknown };
  return typeof tz === "string" && typeof city === "string" &&
      city.length > 0 && city.length <= 200 && isKnownZone(tz)
    ? { tz, city }
    : {};
}

/** Copy only known fields from an untrusted local station record. */
export function readStation(parsed: unknown): Station | null {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const { lat, lon } = parsed as Partial<Station>;
  return typeof lat === "number" && typeof lon === "number" &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, ...cityPart(parsed) } : null;
}

export function loadStation(): Station {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_STATION;
    return readStation(JSON.parse(raw)) ?? DEFAULT_STATION;
  } catch {
    return DEFAULT_STATION;
  }
}

export function saveStation(station: Station): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(station));
  } catch {
    // Storage unavailable (private mode): the session still works, unsaved.
  }
}
