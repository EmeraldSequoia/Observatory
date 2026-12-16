/**
 * CHK gate for REQ-006 — the locale-parsing spec the legacy app never had.
 */
import { describe, expect, it } from "vitest";
import { parseCoordinate } from "./location";

describe("parseCoordinate", () => {
  it("parses plain decimals", () => {
    expect(parseCoordinate("40.7128", "lat")).toBeCloseTo(40.7128, 10);
    expect(parseCoordinate("-74.006", "lon")).toBeCloseTo(-74.006, 10);
  });
  it("accepts comma decimals (the legacy floatValue bug, fixed)", () => {
    expect(parseCoordinate("48,8566", "lat")).toBeCloseTo(48.8566, 10);
  });
  it("rejects garbage instead of returning 0", () => {
    expect(parseCoordinate("abc", "lat")).toBeNull();
    expect(parseCoordinate("", "lat")).toBeNull();
    expect(parseCoordinate("12.3.4", "lat")).toBeNull();
  });
  it("rejects out-of-range values instead of silently clamping", () => {
    expect(parseCoordinate("91", "lat")).toBeNull();
    expect(parseCoordinate("-90.001", "lat")).toBeNull();
    expect(parseCoordinate("181", "lon")).toBeNull();
  });
  it("accepts the poles and the antimeridian boundary", () => {
    expect(parseCoordinate("90", "lat")).toBe(90);
    expect(parseCoordinate("-180", "lon")).toBe(-180);
  });
});

describe("a picked city survives a reload (DEC-060)", () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  it("saves and loads the city's zone and name with the spot", async () => {
    const { loadStation, saveStation } = await import("./location");
    const real = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true });
    try {
      saveStation({ lat: 35.69, lon: 139.69, tz: "Asia/Tokyo", city: "Tokyo, Tokyo, JP" });
      expect(loadStation()).toEqual({ lat: 35.69, lon: 139.69, tz: "Asia/Tokyo", city: "Tokyo, Tokyo, JP" });
      // A zone the browser no longer knows drops the city, never the spot.
      store.set("day4-observatory.station", JSON.stringify({ lat: 1, lon: 2, tz: "Nowhere/X", city: "X" }));
      expect(loadStation()).toEqual({ lat: 1, lon: 2 });
      // A typed spot stores no zone and loads with none.
      saveStation({ lat: 40, lon: -74 });
      expect(loadStation()).toEqual({ lat: 40, lon: -74 });
    } finally {
      Object.defineProperty(globalThis, "localStorage", { value: real, configurable: true });
    }
  });
});
