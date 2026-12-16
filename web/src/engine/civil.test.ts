/**
 * DEC-060 — a picked city's clock. The device here is pinned to Los Angeles,
 * so every city-zone answer is shown to come from the city, not the device.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  activeZone,
  civil,
  civilDayKey,
  civilIn,
  civilInstant,
  instantIn,
  isKnownZone,
  offsetMillisIn,
  useZone,
  zoneShortName,
} from "./civil";
import { stepTime } from "../app/timecontrol";
import { parseEntry, toEntryValue } from "../app/timeentry";
import { fmt12 } from "../app/clock12";
import { dateWords } from "../app/hero";
import { localHoursOfDay } from "../ui/clockface";

// Node reads TZ afresh on each Date call; the app's tsconfig has no Node types.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const savedTz = env.TZ;
beforeAll(() => {
  env.TZ = "America/Los_Angeles";
});
afterAll(() => {
  if (savedTz === undefined) delete env.TZ;
  else env.TZ = savedTz;
});
afterEach(() => useZone(undefined));

const H = 3_600_000;

describe("no city picked: exactly the device's own reading", () => {
  it("matches the native Date getters and constructor", () => {
    useZone(undefined);
    const t = Date.UTC(2026, 11, 4, 18, 7, 25, 450);
    const d = new Date(t);
    expect(civil(t)).toEqual({
      year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), weekday: d.getDay(),
      hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), millisecond: 450,
    });
    expect(civilInstant(2026, 2, 8, 2, 30)).toBe(new Date(2026, 2, 8, 2, 30).getTime());
    expect(activeZone()).toBeUndefined();
  });
  it("an unknown or empty zone falls back to the device, never throws", () => {
    useZone("Mars/Olympus_Mons");
    expect(activeZone()).toBeUndefined();
    useZone("");
    expect(activeZone()).toBeUndefined();
    expect(isKnownZone("Asia/Tokyo")).toBe(true);
    expect(isKnownZone("Nowhere/Special")).toBe(false);
  });
});

describe("DST edges in the city's zone (Chicago), on a Los Angeles device", () => {
  it("spring forward: 2:30 am on 2027-03-14 does not exist and lands at 3:30 CDT", () => {
    const t = instantIn("America/Chicago", 2027, 2, 14, 2, 30);
    expect(t).toBe(Date.UTC(2027, 2, 14, 8, 30)); // 3:30 CDT = 08:30Z
    const c = civilIn("America/Chicago", t);
    expect([c.hour, c.minute]).toEqual([3, 30]);
  });
  it("fall back: 1:30 am on 2026-11-01 happens twice; the first (CDT) is taken", () => {
    expect(instantIn("America/Chicago", 2026, 10, 1, 1, 30)).toBe(Date.UTC(2026, 10, 1, 6, 30));
  });
  it("the offsets either side are the city's, not the device's", () => {
    expect(offsetMillisIn("America/Chicago", Date.UTC(2027, 2, 14, 7, 59))).toBe(-6 * H);
    expect(offsetMillisIn("America/Chicago", Date.UTC(2027, 2, 14, 8, 0))).toBe(-5 * H);
  });
  it("DAY steps keep Chicago's wall clock across both changes (REQ-005)", () => {
    useZone("America/Chicago");
    const before = instantIn("America/Chicago", 2027, 2, 13, 21, 0); // Sat 9 pm CST
    const after = stepTime(before, "day", 1);
    expect(after - before).toBe(23 * H);
    expect(fmt12(after)).toBe("9:00 pm");
    const fall = instantIn("America/Chicago", 2026, 9, 31, 21, 0);
    expect(stepTime(fall, "day", 1) - fall).toBe(25 * H);
    expect(fmt12(stepTime(fall, "day", 1))).toBe("9:00 pm");
  });
  it("the typed entry reads and writes Chicago time, and a skipped time moves forward", () => {
    useZone("America/Chicago");
    const t = parseEntry("2027-03-14T02:30");
    expect(t).toBe(Date.UTC(2027, 2, 14, 8, 30));
    expect(toEntryValue(t as number)).toBe("2027-03-14T03:30:00");
    expect(parseEntry("2027-02-30T12:00")).toBeNull();
  });
});

describe("a city across the date line from the device", () => {
  // 2026-12-04 20:00 in Los Angeles is already Saturday the 5th in Auckland.
  const t = Date.UTC(2026, 11, 5, 4, 0);
  it("the device says Friday the 4th; Auckland says Saturday the 5th", () => {
    useZone(undefined);
    expect(dateWords(t, t)).toBe("Fri Dec 4");
    useZone("Pacific/Auckland");
    expect(dateWords(t, t)).toBe("Sat Dec 5");
    expect(fmt12(t)).toBe("5:00 pm");
    expect(localHoursOfDay(t)).toBeCloseTo(17, 6);
  });
  it("the day key, which every day-anchored memo uses, changes with the zone", () => {
    useZone(undefined);
    const device = civilDayKey(t);
    useZone("Pacific/Auckland");
    expect(civilDayKey(t)).not.toBe(device);
  });
  it("midnight is the city's midnight", () => {
    useZone("Pacific/Auckland");
    // NZDT is UTC+13 in December.
    expect(civilInstant(2026, 11, 5)).toBe(Date.UTC(2026, 11, 4, 11, 0));
  });
  it("names the zone so it cannot be mistaken", () => {
    expect(zoneShortName(t, "Pacific/Auckland")).toMatch(/GMT\+13|NZDT/);
    expect(zoneShortName(t, "Asia/Tokyo")).toMatch(/GMT\+9|JST/);
  });
});

describe("the far past and the edges of the calendar", () => {
  it("years 0–99 are not moved to the 1900s", () => {
    const t = instantIn("Europe/London", 33, 3, 3, 12);
    expect(civilIn("Europe/London", t).year).toBe(33);
  });
  it("1 BCE is year 0, as Date counts it", () => {
    const t = instantIn("UTC", 0, 5, 1, 12);
    expect(civilIn("UTC", t).year).toBe(0);
    expect(civilIn("UTC", instantIn("UTC", -500, 0, 1)).year).toBe(-500);
  });
  it("overflowing fields roll over as the Date constructor's do", () => {
    expect(instantIn("Asia/Tokyo", 2026, 11, 32)).toBe(instantIn("Asia/Tokyo", 2027, 0, 1));
  });
});

describe("years 0–99 on the device's own clock", () => {
  /** The calendar fields the device reads back for an instant. */
  const read = (t: number): number[] => {
    const c = civil(t);
    return [c.year, c.month, c.day, c.hour, c.minute];
  };

  it("a year below 100 is the year written, not one in the 1900s", () => {
    useZone(undefined);
    expect(read(civilInstant(33, 3, 3, 12, 30))).toEqual([33, 3, 3, 12, 30]);
    expect(read(civilInstant(99, 11, 31, 23, 59))).toEqual([99, 11, 31, 23, 59]);
    expect(read(civilInstant(0, 0, 1))).toEqual([0, 0, 1, 0, 0]);
    // Outside 0–99 nothing changed: the constructor's own answer, exactly.
    expect(civilInstant(100, 0, 1)).toBe(new Date(100, 0, 1).getTime());
    expect(civilInstant(-1, 11, 31, 12)).toBe(new Date(-1, 11, 31, 12).getTime());
  });
  it("year 0 is a leap year: 29 February exists and a day on is 1 March", () => {
    useZone(undefined);
    const leapDay = civilInstant(0, 1, 29, 12);
    expect(read(leapDay)).toEqual([0, 1, 29, 12, 0]);
    expect(read(stepTime(civilInstant(0, 1, 28, 12), "day", 1))).toEqual([0, 1, 29, 12, 0]);
    expect(read(stepTime(leapDay, "day", 1))).toEqual([0, 2, 1, 12, 0]);
    expect(read(stepTime(leapDay, "year", 1))).toEqual([1, 1, 28, 12, 0]);
  });
  it("stepping from year 99 crosses into year 100 and back", () => {
    useZone(undefined);
    const last = civilInstant(99, 11, 31, 12);
    expect(read(stepTime(last, "day", 1))).toEqual([100, 0, 1, 12, 0]);
    expect(read(stepTime(last, "month", 1))).toEqual([100, 0, 31, 12, 0]);
    expect(read(stepTime(last, "year", 1))).toEqual([100, 11, 31, 12, 0]);
    expect(read(stepTime(civilInstant(100, 0, 1, 12), "day", -1))).toEqual([99, 11, 31, 12, 0]);
    expect(read(stepTime(civilInstant(98, 5, 15, 12), "year", 1))).toEqual([99, 5, 15, 12, 0]);
    expect(read(stepTime(civilInstant(0, 0, 1, 12), "day", -1))).toEqual([-1, 11, 31, 12, 0]);
  });
  it("overflowing fields still roll over within those years", () => {
    useZone(undefined);
    expect(civilInstant(99, 11, 32)).toBe(civilInstant(100, 0, 1));
    expect(read(civilInstant(50, 0, 1, 25))).toEqual([50, 0, 2, 1, 0]);
    expect(read(civilInstant(0, 12, 1))).toEqual([1, 0, 1, 0, 0]);
  });
});
