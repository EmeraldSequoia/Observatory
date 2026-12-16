import { expect, it } from "vitest";
import { earthMap, elevation, mapPoint } from "./earth-map";

it("keeps north at the top and both edges on the date line", () => {
  expect(mapPoint(0, 0)).toEqual({ lat: 90, lon: -180 });
  expect(mapPoint(1, 1)).toEqual({ lat: -90, lon: 180 });
  expect(mapPoint(0.5, 0.5)).toEqual({ lat: 0, lon: 0 });
  expect(elevation({ lat: 0, lon: 180 }, { lat: 0, lon: -180 })).toBeCloseTo(90);
});

it.each([-23.44, 0, 23.44])("shades the night hemisphere at declination %d", lat => {
  const overhead = { lat, lon: 72 };
  const station = { lat: 40, lon: -74 };
  const { night } = earthMap({ station, overhead, sunHours: 12 }, station);
  for (const { x, start, end } of night.filter(c => c.x % 17 === 0)) {
    for (let y = 0.01; y < 1; y += 0.1) {
      const p = { lat: 90 - 180 * y, lon: (x + 0.5) * 0.6 - 180 };
      expect(y > start && y < end).toBe(elevation(p, overhead) < 0);
    }
  }
});
