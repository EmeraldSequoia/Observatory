import { describe, expect, it } from "vitest";
import { midnightUp, orientedPoint, playbackUnit } from "./playback";
import { bearing } from "./scene-plinth";
import { jumpTime, stepTime } from "./timecontrol";
import { civilDayKey, useZone } from "../engine/civil";
import { twilight } from "../engine/twilight";

describe("observing tools (DEC-062)", () => {
  it("flips only a recognised preference and inverts both pointer axes", () => {
    expect([null, "", "noon", "true", "midnight"].map(midnightUp)).toEqual([false, false, false, false, true]);
    expect(orientedPoint(4, -7, true)).toEqual({ x: -4, y: 7 });
    expect(orientedPoint(4, -7, false)).toEqual({ x: 4, y: -7 });
  });

  it("bounds playback to the offered steps and clamps leap days", () => {
    expect(playbackUnit("century")).toBe("hour");
    expect(playbackUnit("year")).toBe("year");
    expect(new Date(stepTime(+new Date(2024, 1, 29), "year", 1))).toEqual(new Date(2025, 1, 28));
  });

  it("uses north at a rounded 360 and flags a body below the horizon", () => {
    expect(bearing({ altitudeDeg: -15, azimuthDeg: 359.9 })).toBe("15° below, north · az 0°");
  });

  it("keeps both astronomical crossings on the chosen local date or reports absence", () => {
    const day = new Date(2026, 5, 21, 12);
    const pair = twilight(+day, 0, 0);
    for (const instant of [pair.dawn, pair.dusk]) {
      expect(instant).not.toBeNull();
      expect(new Date(instant!).toDateString()).toBe(day.toDateString());
    }
    expect(new Date(pair.dawn!).getUTCHours()).toBe(4);
    expect(new Date(pair.dusk!).getUTCHours()).toBe(19);
    expect(twilight(+day, 80, 0)).toEqual({ dawn: null, dusk: null });
  });

  it("uses the selected city's date for both crossings across the date line", () => {
    try {
      const t = Date.UTC(2026, 11, 3, 23, 37);
      for (const zone of ["Pacific/Honolulu", "Pacific/Kiritimati"]) {
        useZone(zone);
        const pair = twilight(t, 1.87, -157.4);
        for (const event of [pair.dawn, pair.dusk]) {
          expect(event).not.toBeNull();
          expect(civilDayKey(event!)).toBe(civilDayKey(t));
        }
      }
    } finally {
      useZone(undefined);
    }
  });

  it.each(["rise", "peak", "set"] as const)("moves beyond the previous lunar %s", (kind) => {
    const t = Date.UTC(2026, 5, 21);
    const next = jumpTime(t, "Moon", kind, 40, -74)!;
    expect(next).toBeGreaterThan(t);
    expect(jumpTime(next, "Moon", kind, 40, -74)! - next).toBeGreaterThan(20 * 3600000);
  });
});
