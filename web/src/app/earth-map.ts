import type { EarthPoint, SceneEarth } from "./scene";

export interface EarthMap {
  readonly night: readonly { x: number; start: number; end: number }[];
  readonly sun: { x: number; y: number };
  readonly point: { x: number; y: number };
  readonly description: string;
}

const rad = Math.PI / 180;
const project = (p: EarthPoint) => ({ x: (p.lon + 180) / 360, y: (90 - p.lat) / 180 });

export function mapPoint(x: number, y: number): EarthPoint {
  const unit = (v: number) => Math.max(0, Math.min(1, v));
  return { lon: Math.round(unit(x) * 360 - 180), lat: Math.round(90 - unit(y) * 180) };
}

/** Solar elevation from the dot product of the surface normal and Sun direction. */
export function elevation(point: EarthPoint, sun: EarthPoint): number {
  const p = point.lat * rad, d = sun.lat * rad;
  const dot = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos((point.lon - sun.lon) * rad);
  return Math.asin(Math.min(1, Math.max(-1, dot))) / rad;
}

/** Work in fractions of the equirectangular reference map. Along a meridian
 * the sign changes at tan(latitude) = -cos(hour angle) / tan(declination).
 * At an equinox each meridian is entirely lit or entirely dark. */
export function earthMap(earth: SceneEarth, point: EarthPoint): EarthMap {
  const sun = earth.overhead;
  const slope = Math.tan(sun.lat * rad);
  const night = Array.from({ length: 600 }, (_, x) => {
    const cos = Math.cos(((x + 0.5) * 0.6 - 180 - sun.lon) * rad);
    if (slope === 0) return { x, start: 0, end: cos < 0 ? 1 : 0 };
    const edge = 0.5 + Math.atan(cos / slope) / Math.PI;
    return slope > 0 ? { x, start: edge, end: 1 } : { x, start: 0, end: edge };
  });
  const height = elevation(point, sun);
  const location = Math.abs(point.lat).toFixed(1) + "°" + (point.lat < 0 ? "S" : "N") + " " +
    Math.abs(point.lon).toFixed(1) + "°" + (point.lon < 0 ? "W" : "E");
  return {
    night, sun: project(sun), point: project(point),
    description: location + " · Sun " + Math.abs(height).toFixed(1) + "° " + (height < 0 ? "below" : "above") + " the horizon",
  };
}
