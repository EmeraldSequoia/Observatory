import { expect, it } from "vitest";
import { diagram, scene } from "./scene";
import { frame } from "../engine/frame";

const time = Date.UTC(2026, 5, 21, 12);

it("agrees with independent PyEphem 4.2.1 longitudes at the June solstice", () => {
  // degrees(body("2026/6/21 12:00").hlon), Sun.hlon for Earth.
  const reference = [230.038, 192.463, 270.146, 30.493, 123.352, 7.715, 61.864, 2.404];
  const dots = frame(time, 0, 0, true).orbits;
  expect(dots.map(d => d.name)).toEqual(["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"]);
  dots.forEach((d, i) => expect(Math.abs(d.longitude - reference[i]!)).toBeLessThan(0.02));
  expect(dots[2]!.distanceAU).toBeCloseTo(1.016, 2);
});

it("places zero on the right and increasing longitude counterclockwise", () => {
  const dots = diagram([0, 90, 180, 270].map(longitude => ({ name: "Test", longitude, distanceAU: 1 })));
  expect(dots.map(d => [Math.round(d.x), Math.round(d.y)])).toEqual([[230, 200], [200, 148], [126, 200], [200, 296]]);
});

it("switches the diagram on and off even at the same frozen instant", () => {
  const request = { nowUnixMillis: time, displayedUnixMillis: time, station: { lat: 40, lon: -74 }, chart: null, lit: null };
  expect(scene(request).orbits).toEqual([]);
  expect(scene({ ...request, showOrbits: true }).orbits).toHaveLength(8);
  expect(scene(request).orbits).toEqual([]);
});
