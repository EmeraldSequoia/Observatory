import { describe, expect, it } from "vitest";
import { jumpTime } from "./timecontrol";
import { useZone } from "../engine/civil";
import { frame } from "../engine/frame";
import { twilight } from "../engine/twilight";

// Independent PyEphem 4.2.1 reference, observer 40 N, 0 E at sea level.
// UTC 2026-06-21 noon. next_rising/next_setting use the upper limb at
// -34 arcmin with pressure=0. Peak is next_transit. Times are UTC day + HMS.
// Allow a minute for differences in ephemerides, limb and refraction models.
const t = Date.parse("2026-06-21T12:00:00Z");
const at = (stamp: string) => Date.parse("2026-06-" + stamp + "Z");
const events = [
  ["Sun", "22T04:31:34", "21T12:01:49", "21T19:32:16"],
  ["Moon", "22T12:44:15", "21T17:50:35", "21T23:50:29"],
  ["Mercury", "22T06:23:35", "21T13:43:17", "21T21:01:50"],
  ["Venus", "22T07:38:24", "21T14:50:35", "21T22:04:01"],
  ["Mars", "22T02:21:28", "22T09:30:18", "21T16:39:51"],
  ["Jupiter", "22T06:41:58", "21T14:02:19", "21T21:19:39"],
  ["Saturn", "22T00:39:23", "22T06:52:22", "21T13:09:01"],
] as const;

describe("DEC-062 independent observing references", () => {
  for (const [body, rise, peak, set] of events) {
    it(body + " reaches the next rise, transit and set", () => {
      for (const kind of ["rise", "peak", "set"] as const) {
        const hit = jumpTime(t, body, kind, 40, 0);
        expect(hit).not.toBeNull();
        expect(Math.abs(Number(hit) - at({ rise, peak, set }[kind])), kind).toBeLessThan(60_000);
      }
    });
  }

  it("matches apparent bearings at 1010 mbar, 10 C", () => {
    const { sun, moon } = frame(t, 40, 0);
    expect(sun.altitudeDeg).toBeCloseTo(73.438, 1);
    expect(sun.azimuthDeg).toBeCloseTo(178.538, 1);
    expect(moon.altitudeDeg).toBeCloseTo(3.066, 1);
    expect(moon.azimuthDeg).toBeCloseTo(93.107, 1);
  });

  it("matches both geometric solar centre crossings at -18 degrees", () => {
    useZone("UTC");
    try {
      const { dawn, dusk } = twilight(t, 40, 0);
      expect(Math.abs(Number(dawn) - at("21T02:27:54"))).toBeLessThan(60_000);
      expect(Math.abs(Number(dusk) - at("21T21:35:42"))).toBeLessThan(60_000);
    } finally {
      useZone(null);
    }
  });
});
