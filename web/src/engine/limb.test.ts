import { describe, expect, it } from "vitest";
import { frame } from "./frame";
import { brightLimb } from "./limb";

describe("local Moon orientation", () => {
  const moon = { altitude: 0, azimuth: 350 };
  it("uses clockwise screen angles and wraps north", () => {
    expect(brightLimb(moon, { altitude: 0, azimuth: 10 })).toBeCloseTo(0);
    expect(brightLimb(moon, { altitude: 50, azimuth: 350 })).toBeCloseTo(-Math.PI / 2);
    expect(brightLimb(moon, { altitude: -50, azimuth: 350 })).toBeCloseTo(Math.PI / 2);
    expect(brightLimb(moon, moon)).toBe(0);
    expect(brightLimb(moon, { altitude: 0, azimuth: 170 })).toBe(0);
  });
  // Independent PyEphem 4.2.1, zero pressure, Greenwich meridian. Parallactic
  // angle minus equatorial Moon-to-Sun position angle minus 90 degrees.
  it.each([[40, 18, -20.886], [-40, 18, 153.708], [40, 12, -73.449], [-40, 12, -153.575]])(
    "matches the sky at latitude %d and UTC hour %d", (lat, hour, angle) => {
      const state = frame(Date.UTC(2026, 5, 21, hour), lat, 0);
      expect(Math.abs(state.moon.brightLimbRad * 180 / Math.PI - angle)).toBeLessThan(0.1);
    });
});
