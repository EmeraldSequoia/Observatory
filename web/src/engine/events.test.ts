/**
 * The jumps' search (DEC-057, amended 2026-12-04): the next rise, peak or set
 * strictly after an instant. The sun is held to JPL Horizons' own crossings
 * (CHK-001's fixture); the planets, which that fixture does not carry, are
 * held to the geometry that defines each event — apparent altitude zero and
 * climbing at a rise, falling at a set, the highest point at a peak.
 */
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import { JUMP_WINDOW_DAYS, nextHorizonEvent, type HorizonEventKind } from "./events";
import { HORIZONS_REFERENCE } from "./horizons-reference";

const MINUTE = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const NYC = { lat: 40.0, lon: -74.0 };

const altitude = (body: Body, at: number, lat: number, lon: number): number => {
  const observer = new Observer(lat, lon, 0);
  const date = new Date(at);
  const eq = Equator(body, date, observer, true, true);
  return Horizon(date, observer, eq.ra, eq.dec, "normal").altitude;
};

describe("the sun's next rise and set match JPL Horizons", () => {
  const cases = HORIZONS_REFERENCE.flatMap((c) =>
    c.events
      .filter((e) => (e.kind === "sunrise" || e.kind === "sunset") && e.jplCrossingUtc !== null)
      .map((e) => ({ c, e })),
  );
  it("the fixture carries sun events to check against", () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
  });
  for (const { c, e } of cases) {
    it(`${c.id} ${e.kind}`, () => {
      const jpl = Date.parse(e.jplCrossingUtc!);
      const kind: HorizonEventKind = e.kind === "sunrise" ? "rise" : "set";
      // Asked from three hours before, the next one is JPL's, to the quarter
      // minute CHK-001 holds the readouts to.
      const got = nextHorizonEvent(Body.Sun, kind, c.location.latDeg, c.location.lonDeg, jpl - 3 * HOUR);
      expect(got).not.toBeNull();
      expect(Math.abs(got! - jpl)).toBeLessThan(MINUTE / 4);
    });
  }
});

describe("a press moves on from the event it landed on", () => {
  for (const kind of ["rise", "peak", "set"] as const) {
    it(`five sun ${kind}s from New York walk a day at a time`, () => {
      let t = Date.UTC(2026, 11, 3, 23, 37);
      const seen: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        const next = nextHorizonEvent(Body.Sun, kind, NYC.lat, NYC.lon, t);
        expect(next).not.toBeNull();
        expect(next!).toBeGreaterThan(t);
        seen.push(next!);
        t = next!;
      }
      for (let i = 1; i < seen.length; i += 1) {
        const gap = seen[i]! - seen[i - 1]!;
        expect(gap).toBeGreaterThan(DAY - 10 * MINUTE);
        expect(gap).toBeLessThan(DAY + 10 * MINUTE);
      }
    });
  }

  it("the answer is strictly after the instant, never the instant itself", () => {
    const rise = nextHorizonEvent(Body.Sun, "rise", NYC.lat, NYC.lon, Date.UTC(2026, 11, 4, 0, 0))!;
    // Landed exactly on the rise: the next press goes to tomorrow's, not this one.
    const again = nextHorizonEvent(Body.Sun, "rise", NYC.lat, NYC.lon, rise)!;
    expect(again - rise).toBeGreaterThan(DAY - 10 * MINUTE);
  });
});

describe("the planets' events are the events they name", () => {
  const PLANETS: readonly (readonly [string, Body])[] = [
    ["Mercury", Body.Mercury], ["Venus", Body.Venus], ["Mars", Body.Mars],
    ["Jupiter", Body.Jupiter], ["Saturn", Body.Saturn],
  ];
  const from = Date.UTC(2026, 11, 4, 0, 37);
  for (const [name, body] of PLANETS) {
    it(`${name} from New York: rise climbs through zero, set falls through it, peak is the top`, () => {
      const rise = nextHorizonEvent(body, "rise", NYC.lat, NYC.lon, from)!;
      const set = nextHorizonEvent(body, "set", NYC.lat, NYC.lon, from)!;
      const peak = nextHorizonEvent(body, "peak", NYC.lat, NYC.lon, from)!;
      for (const t of [rise, set, peak]) {
        expect(t).toBeGreaterThan(from);
        expect(t - from).toBeLessThan(DAY + HOUR);
      }
      expect(Math.abs(altitude(body, rise, NYC.lat, NYC.lon))).toBeLessThan(0.05);
      expect(altitude(body, rise + 5 * MINUTE, NYC.lat, NYC.lon)).toBeGreaterThan(altitude(body, rise - 5 * MINUTE, NYC.lat, NYC.lon));
      expect(Math.abs(altitude(body, set, NYC.lat, NYC.lon))).toBeLessThan(0.05);
      expect(altitude(body, set + 5 * MINUTE, NYC.lat, NYC.lon)).toBeLessThan(altitude(body, set - 5 * MINUTE, NYC.lat, NYC.lon));
      const top = altitude(body, peak, NYC.lat, NYC.lon);
      expect(top).toBeGreaterThan(0);
      expect(top).toBeGreaterThanOrEqual(altitude(body, peak - 20 * MINUTE, NYC.lat, NYC.lon));
      expect(top).toBeGreaterThanOrEqual(altitude(body, peak + 20 * MINUTE, NYC.lat, NYC.lon));
    });
  }
});

describe("polar day and polar night", () => {
  // Longyearbyen, 78.2°N: the sun last set in late October and next rises in
  // mid-February; in summer it last rose in April and next sets in late August.
  const LYR = { lat: 78.22, lon: 15.65 };

  it("in the polar night, the next sunrise is months away and the jump goes there", () => {
    const from = Date.UTC(2026, 11, 4, 12, 0);
    const rise = nextHorizonEvent(Body.Sun, "rise", LYR.lat, LYR.lon, from)!;
    expect(new Date(rise).toISOString().slice(0, 10)).toBe("2027-02-16");
    // The sun never climbs above the horizon in between, so no peak counts
    // until the day it rises.
    const peak = nextHorizonEvent(Body.Sun, "peak", LYR.lat, LYR.lon, from)!;
    expect(peak).toBeGreaterThan(rise);
    expect(peak - rise).toBeLessThan(DAY);
  });

  it("in the midnight sun, the next sunset is months away and the jump goes there", () => {
    const from = Date.UTC(2026, 5, 1, 12, 0);
    const set = nextHorizonEvent(Body.Sun, "set", LYR.lat, LYR.lon, from)!;
    expect(new Date(set).toISOString().slice(0, 10)).toBe("2026-08-24");
    // A peak every day: the sun is up at every transit of the polar day.
    const peak = nextHorizonEvent(Body.Sun, "peak", LYR.lat, LYR.lon, from)!;
    expect(peak - from).toBeLessThan(DAY);
  });

  it("even at the pole the sun's one sunrise a year is inside the window", () => {
    const rise = nextHorizonEvent(Body.Sun, "rise", 89.9, 0, Date.UTC(2026, 3, 1))!;
    expect(new Date(rise).toISOString().slice(0, 10)).toBe("2027-03-18");
    expect(rise - Date.UTC(2026, 3, 1)).toBeLessThan(JUMP_WINDOW_DAYS * DAY);
  });
});

describe("a planet that does not rise, and one that does not set", () => {
  // Saturn stands 10.6° to 16.8° north of the equator through 2029, so from
  // 85°S it is at least 5.6° below the horizon at its highest, and from 85°N
  // at least 5.6° above it at its lowest. The test checks that premise before
  // relying on it.
  const from = Date.UTC(2029, 0, 15);
  const north = (at: number): number =>
    Equator(Body.Saturn, new Date(at), new Observer(0, 0, 0), true, true).dec;

  it("Saturn's declination is where the cases need it for the whole window", () => {
    for (let d = 0; d <= JUMP_WINDOW_DAYS + 1; d += 3) {
      expect(north(from + d * DAY)).toBeGreaterThan(6.5);
    }
  });

  it("from 85°S Saturn never rises: no rise, no set, and no peak worth the name", () => {
    expect(nextHorizonEvent(Body.Saturn, "rise", -85, 0, from)).toBeNull();
    expect(nextHorizonEvent(Body.Saturn, "set", -85, 0, from)).toBeNull();
    expect(nextHorizonEvent(Body.Saturn, "peak", -85, 0, from)).toBeNull();
  });

  it("from 85°N Saturn never sets: no rise, no set, but a peak every sidereal day", () => {
    expect(nextHorizonEvent(Body.Saturn, "rise", 85, 0, from)).toBeNull();
    expect(nextHorizonEvent(Body.Saturn, "set", 85, 0, from)).toBeNull();
    const peak = nextHorizonEvent(Body.Saturn, "peak", 85, 0, from)!;
    expect(peak - from).toBeLessThan(DAY);
    expect(altitude(Body.Saturn, peak, 85, 0)).toBeGreaterThan(5);
  });
});
