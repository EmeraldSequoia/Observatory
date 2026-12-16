import { readStation, type Station } from "./location";

/** A local bookmark is a snapshot. Its label is never a location search query. */
export interface Site {
  readonly name: string;
  readonly station: Station;
}

export interface SiteBook {
  readonly sites: readonly Site[];
  readonly notice: string;
  readonly available: boolean;
  save(name: string, station: Station): SiteBook;
  remove(site: Site): SiteBook;
}

const KEY = "day4.sites.v1";
const LIMIT = 24;

function nameOf(value: unknown): string {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return "";
  const name = value.trim();
  return name.length <= 40 ? name : "";
}

function decode(raw: string | null): Site[] | null {
  if (raw === null) return [];
  if (raw.length > 65536) return null;
  const items: unknown = JSON.parse(raw);
  if (!Array.isArray(items) || items.length > LIMIT) return null;
  const sites: Site[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") return null;
    const name = nameOf(item.name);
    const station = readStation(item.station);
    if (!name || !station || sites.some((s) => s.name.toLowerCase() === name.toLowerCase())) return null;
    if (station.tz !== item.station.tz || station.city !== item.station.city) return null;
    sites.push({ name, station });
  }
  return sites;
}

/** Refresh at open. Do not overwrite a list changed in another tab. */
export function openSites(store: Pick<Storage, "getItem" | "setItem">, message = ""): SiteBook {
  let raw: string | null = null;
  let entries: Site[] | null = null;
  try {
    raw = store.getItem(KEY);
    entries = decode(raw);
  } catch { /* Storage denied or malformed JSON. */ }
  const sites = entries ?? [];
  const notice = entries === null ? "Saved sites unavailable in this browser." : message;
  const update = (next: Site[], success: string): SiteBook => {
    try {
      if (store.getItem(KEY) !== raw) return openSites(store, "Sites changed in another tab. Try again.");
      const encoded = JSON.stringify(next);
      if (!decode(encoded)) return openSites(store, "Invalid site. Check the station and try again.");
      store.setItem(KEY, encoded);
      if (store.getItem(KEY) !== encoded) return openSites(store, "Could not confirm changes on this device.");
      return openSites(store, success);
    } catch {
      return openSites(store, "Could not save changes on this device.");
    }
  };
  const book: SiteBook = {
    sites, notice, available: entries !== null,
    save(value, station) {
      if (!entries) return book;
      const name = nameOf(value);
      if (!name) return openSites(store, "Enter a site name of 1–40 characters.");
      if (sites.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
        return openSites(store, "That name is in use. Choose another.");
      }
      if (sites.length >= LIMIT) return openSites(store, "Remove a site before adding another.");
      return update([...sites, { name, station }], "Site saved on this device.");
    },
    remove(site) {
      if (!sites.includes(site)) return book;
      return update(sites.filter((s) => s !== site), "Site removed. The active station is unchanged.");
    },
  };
  return book;
}
