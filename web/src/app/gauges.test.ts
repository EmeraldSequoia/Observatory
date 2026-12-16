import { expect, it } from "vitest";
import { scene } from "./scene";

it("turns the right-facing needle down for a Sun below the horizon", () => {
  const t = Date.UTC(2026, 5, 21, 0);
  const { gauges } = scene({
    displayedUnixMillis: t, nowUnixMillis: t, station: { lat: 40, lon: 0 }, lit: null, chart: null,
  });
  expect(gauges[0]?.fromHorizon).toBeGreaterThan(25);
  expect(gauges[0]?.reading).toContain("below");
});

it("supplies seven directions in screen coordinates for a northern summer noon", () => {
  const t = Date.UTC(2026, 5, 21, 12);
  const { gauges } = scene({
    displayedUnixMillis: t, nowUnixMillis: t, station: { lat: 40, lon: 0 }, lit: null, chart: null,
  });
  expect(gauges.map(g => g.name).sort()).toEqual(["Jupiter", "Mars", "Mercury", "Moon", "Saturn", "Sun", "Venus"]);
  expect(gauges[0]?.fromHorizon).toBeCloseTo(-73.438, 1);
  expect(gauges[0]?.fromNorth).toBeCloseTo(178.538, 1);
  expect(gauges[1]?.reading).toContain("az 93°");
  expect(gauges.find(g => g.name === "Mars")?.fromNorth).toBeCloseTo(247.14, 1);
});
