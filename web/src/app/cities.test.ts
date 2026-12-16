/**
 * DEC-060 — the bundled city list: searching it, and naming any spot by it.
 */
import { describe, expect, it } from "vitest";
import {
  cityIndex,
  cityLabel,
  coordinateName,
  distanceKm,
  fold,
  NAME_RADIUS_KM,
  placeName,
  type CityData,
} from "./cities";
import { CITY_COUNTRIES, CITY_REGIONS, CITY_ROWS, CITY_ZONES } from "./cities-data";

/** One row in the bundled format: name, ascii, region, country, lat*100, lon*100, zone. */
const row = (name: string, ascii: string, r: number, c: number, lat: number, lon: number, z: number): string =>
  [name, ascii, r, c, Math.round(lat * 100), Math.round(lon * 100), z].join("\t");

const SAMPLE: CityData = {
  zones: ["America/Chicago", "Europe/Zurich", "America/New_York"],
  countries: ["US", "CH"],
  regions: ["Texas", "Zurich", "Illinois", "Missouri", "New York"],
  rows: [
    row("New York City", "", 4, 0, 40.71, -74.01, 2),
    row("Fort Worth", "", 0, 0, 32.75, -97.33, 0),
    row("Zürich", "zurich", 1, 1, 47.37, 8.55, 1),
    row("Springfield", "", 3, 0, 37.22, -93.3, 0),
    row("Springfield", "", 2, 0, 39.8, -89.64, 0),
  ].join("\n"),
};
const index = cityIndex(SAMPLE);

describe("search", () => {
  it("finds by the start of the name, case and accents ignored", () => {
    expect(index.search("fort").map((c) => c.name)).toEqual(["Fort Worth"]);
    expect(index.search("ZUR")[0]?.name).toBe("Zürich");
    expect(index.search("zür")[0]?.name).toBe("Zürich");
  });
  it("a later word matches after every name-start match", () => {
    expect(index.search("york").map((c) => c.name)).toEqual(["New York City"]);
  });
  it("a comma narrows by region or country", () => {
    expect(index.search("springfield, il").map((c) => c.region)).toEqual(["Illinois"]);
    expect(index.search("springfield, mis").map((c) => c.region)).toEqual(["Missouri"]);
    expect(index.search("zurich, ch")).toHaveLength(1);
  });
  it("no match is an empty list, and so is an empty query", () => {
    expect(index.search("qqqzzz")).toEqual([]);
    expect(index.search("   ")).toEqual([]);
    expect(index.search("springfield, wyoming")).toEqual([]);
  });
  it("every city carries its IANA zone", () => {
    expect(index.search("fort")[0]?.tz).toBe("America/Chicago");
    expect(cityLabel(index.search("fort")[0]!)).toBe("Fort Worth, Texas, US");
  });
});

describe("naming a spot by the nearest city", () => {
  // A point d km due north of Fort Worth (one degree of latitude ≈ 111.195 km).
  const north = (km: number) => ({ lat: 32.75 + km / 111.195, lon: -97.33 });

  it("15 km away is the city itself", () => {
    const p = north(15);
    expect(distanceKm(32.75, -97.33, p.lat, p.lon)).toBeCloseTo(15, 1);
    expect(placeName(index, p.lat, p.lon).text).toBe("Fort Worth");
  });
  it("17 km away is miles and a direction from it", () => {
    const p = north(17);
    expect(17).toBeGreaterThan(NAME_RADIUS_KM);
    expect(placeName(index, p.lat, p.lon).text).toBe("11 mi N of Fort Worth");
  });
  it("the direction is from the city to the spot", () => {
    expect(placeName(index, 32.65, -97.6).text).toMatch(/^\d+ mi (W|SW) of Fort Worth$/);
  });
  it("far from every city, or with no list, it is the coordinates", () => {
    expect(placeName(index, -45, -140).text).toBe(coordinateName(-45, -140));
    expect(placeName(null, 40, -74).text).toBe("40.0°N 74.0°W");
  });
});

describe("the bundled list (GeoNames, CC BY 4.0)", () => {
  const real = cityIndex({ zones: CITY_ZONES, countries: CITY_COUNTRIES, regions: CITY_REGIONS, rows: CITY_ROWS });
  it("holds the stated 12,109 cities, every zone one this browser knows", () => {
    expect(real.size).toBe(12109);
    for (const z of CITY_ZONES) expect(() => new Intl.DateTimeFormat("en-US", { timeZone: z })).not.toThrow();
  });
  it("finds well-known cities with their zones", () => {
    const fw = real.search("fort worth")[0];
    expect([fw?.name, fw?.region, fw?.tz]).toEqual(["Fort Worth", "Texas", "America/Chicago"]);
    expect(real.search("tokyo")[0]?.tz).toBe("Asia/Tokyo");
    expect(real.search("auckland")[0]?.tz).toBe("Pacific/Auckland");
    expect(real.search("sao paulo")[0]?.name).toBe("São Paulo");
  });
  it("the most populous match comes first", () => {
    expect(real.search("london")[0]?.country).toBe("GB");
    expect(real.search("paris")[0]?.country).toBe("FR");
  });
  it("folding is what the index searches by", () => {
    expect(fold("  Zürich ")).toBe("zurich");
  });
});
