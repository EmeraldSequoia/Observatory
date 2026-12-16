/**
 * Cities: search by name, and a name for any spot (DEC-060).
 *
 * The list is bundled with the app (app/cities-data.ts, GeoNames via
 * Emerald, CC BY 4.0), so a search never touches the network. Pure: the index
 * is built from the data it is handed, so tests use a synthetic list.
 */

import { compassAbbrev } from "./transcript";

export interface City {
  readonly name: string;
  readonly region: string;
  readonly country: string;
  readonly lat: number;
  readonly lon: number;
  /** IANA zone, e.g. "America/Chicago". */
  readonly tz: string;
}

export interface CityData {
  readonly zones: readonly string[];
  readonly countries: readonly string[];
  readonly regions: readonly string[];
  /** Tab-separated rows, newline-joined; see cities-data.ts. */
  readonly rows: string;
}

/** "Fort Worth, Texas, US" — the full name, for results and spoken labels. */
export function cityLabel(c: City): string {
  return [c.name, c.region, c.country].filter((p) => p !== "").join(", ");
}

/** Lower-case, accents off: "Zürich" and "zurich" are the same search. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Within this distance a spot is called by the city's own name. */
export const NAME_RADIUS_KM = 16;
/** Beyond this, "1,900 mi SW of Honolulu" says less than the coordinates do. */
export const FAR_LIMIT_MI = 250;
const KM_PER_MI = 1.609344;
const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180;

/** Great-circle distance in km. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial bearing from the first point to the second, degrees clockwise from north. */
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * RAD;
  const p2 = lat2 * RAD;
  const dl = (lon2 - lon1) * RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

/** "40.0°N 74.0°W" — what a spot is called when no city is near enough. */
export function coordinateName(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? "E" : "W"}`;
}

export interface PlaceName {
  /** "Fort Worth", "12 mi NW of Fort Worth", or "31.2°N 97.9°W". */
  readonly text: string;
  /** The city it is named by, or null when named by coordinates. */
  readonly city: City | null;
}

export interface CityIndex {
  readonly size: number;
  /** Up to `limit` cities for what was typed, best first; [] for no match. */
  search(query: string, limit?: number): City[];
  /** The nearest city and how far it is, or null for an empty list. */
  nearest(lat: number, lon: number): { readonly city: City; readonly km: number } | null;
}

/** Build the index once; the rows are parsed here and never again. */
export function cityIndex(data: CityData): CityIndex {
  const cities: City[] = [];
  const keys: string[] = [];
  const regionKeys: string[] = [];
  for (const line of data.rows.split("\n")) {
    if (line === "") continue;
    const [name = "", ascii = "", region = "0", country = "0", lat = "0", lon = "0", zone = "0"] =
      line.split("\t");
    const city: City = {
      name,
      region: data.regions[Number(region)] ?? "",
      country: data.countries[Number(country)] ?? "",
      lat: Number(lat) / 100,
      lon: Number(lon) / 100,
      tz: data.zones[Number(zone)] ?? "UTC",
    };
    cities.push(city);
    // Both spellings are searched: "Zürich" by its own and "zurich" by GeoNames' ASCII form.
    keys.push(ascii === "" ? fold(name) : `${fold(name)}\n${ascii}`);
    regionKeys.push(`${fold(city.region)}\n${city.country.toLowerCase()}`);
  }

  const startsAt = (key: string, q: string): number => {
    // 0: the name starts with it; 1: a later word does ("york" → New York); -1: neither.
    for (const k of key.split("\n")) if (k.startsWith(q)) return 0;
    for (const k of key.split("\n")) if (k.includes(` ${q}`) || k.includes(`-${q}`)) return 1;
    return -1;
  };

  return {
    size: cities.length,
    search(query: string, limit = 8): City[] {
      // "Springfield, il" narrows by region or country after a comma.
      const [rawName = "", ...rest] = query.split(",");
      const q = fold(rawName);
      const where = fold(rest.join(","));
      if (q === "") return [];
      const tiers: City[][] = [[], []];
      for (let i = 0; i < cities.length; i++) {
        const tier = startsAt(keys[i] as string, q);
        if (tier < 0) continue;
        if (where !== "" && !(regionKeys[i] as string).split("\n").some((k) => k.startsWith(where))) continue;
        const bucket = tiers[tier] as City[];
        // Rows are most-populous first, so each tier is already ranked.
        if (bucket.length < limit) bucket.push(cities[i] as City);
        if ((tiers[0] as City[]).length >= limit) break;
      }
      return [...(tiers[0] as City[]), ...(tiers[1] as City[])].slice(0, limit);
    },
    nearest(lat: number, lon: number) {
      let best: City | null = null;
      let bestKm = Infinity;
      for (const c of cities) {
        const km = distanceKm(lat, lon, c.lat, c.lon);
        if (km < bestKm) {
          bestKm = km;
          best = c;
        }
      }
      return best === null ? null : { city: best, km: bestKm };
    },
  };
}

/**
 * What to call a spot: the nearest city's name within NAME_RADIUS_KM, else
 * "12 mi NW of Fort Worth" (miles — Day4 has no units setting and is a US
 * ministry), else, past FAR_LIMIT_MI or with no list, the coordinates.
 */
export function placeName(index: CityIndex | null, lat: number, lon: number): PlaceName {
  const near = index?.nearest(lat, lon) ?? null;
  if (near === null) return { text: coordinateName(lat, lon), city: null };
  if (near.km <= NAME_RADIUS_KM) return { text: near.city.name, city: near.city };
  const mi = Math.round(near.km / KM_PER_MI);
  if (mi > FAR_LIMIT_MI) return { text: coordinateName(lat, lon), city: null };
  const dir = compassAbbrev(bearingDeg(near.city.lat, near.city.lon, lat, lon));
  return { text: `${mi.toLocaleString("en-US")} mi ${dir} of ${near.city.name}`, city: near.city };
}
