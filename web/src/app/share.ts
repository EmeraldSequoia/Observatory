import { PLANETS } from "../engine/planets";
import { isKnownZone } from "../engine/civil";
import { CONSTELLATIONS } from "./constellations";
import type { Mode } from "./mode";
import type { Station } from "./location";

/** A single held view, never an instruction to edit the recipient’s settings. */
export interface SharedView {
  readonly at: number;
  readonly mode: Mode;
  readonly midnight: boolean;
  readonly target: string | null;
  readonly station?: Station;
}

function allowed(mode: Mode, target: string): boolean {
  return mode === "constellations" ? CONSTELLATIONS.some(c => c.name === target)
    : PLANETS.some(([name]) => name === target);
}

export function shareFragment(view: SharedView): string | null {
  const { mode, midnight, target, station } = view;
  const params = new URLSearchParams({
    sky: "1", at: String(Math.floor(view.at / 1000)), mode, top: midnight ? "0" : "12",
  });
  if (target && allowed(mode, target)) params.set("target", target);
  if (station) {
    params.set("lat", station.lat.toFixed(1));
    params.set("lon", station.lon.toFixed(1));
    params.set("tz", station.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  }
  const fragment = "#" + params.toString();
  return readView(fragment) ? fragment : null;
}

export function readView(hash: string): SharedView | null {
  if (!hash.startsWith("#sky=1&") || hash.length > 384) return null;
  const q = new URLSearchParams(hash.slice(1));
  const keys = ["sky", "at", "mode", "top", "target", "lat", "lon", "tz"];
  for (const key of q.keys()) if (!keys.includes(key) || q.getAll(key).length !== 1) return null;
  const mode = q.get("mode");
  if (mode !== "day4" && mode !== "constellations" && mode !== "planets") return null;
  const seconds = q.get("at") ?? "";
  if (!/^-?\d{1,12}$/.test(seconds)) return null;
  const at = Number(seconds) * 1000;
  const year = new Date(at).getUTCFullYear();
  if (year < 1000 || year > 9999) return null;
  const top = q.get("top");
  if (top !== "0" && top !== "12") return null;
  const target = q.get("target");
  if (target !== null && !allowed(mode, target)) return null;
  const view = { at, mode, midnight: top === "0", target } satisfies SharedView;
  if (!q.has("lat") && !q.has("lon") && !q.has("tz")) return view;
  const lat = q.get("lat") ?? "", lon = q.get("lon") ?? "", tz = q.get("tz") ?? "";
  const coordinate = /^-?\d{1,3}\.\d$/;
  if (!coordinate.test(lat) || !coordinate.test(lon) || Math.abs(+lat) > 90 || Math.abs(+lon) > 180 ||
      !/^[A-Za-z0-9_+\/-]{1,64}$/.test(tz) || !isKnownZone(tz)) return null;
  return { ...view, station: { lat: +lat, lon: +lon, tz, city: "Shared area" } };
}
