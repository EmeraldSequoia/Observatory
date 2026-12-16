/**
 * DEC-060 — the city list: searching it, and naming any spot by it. The
 * shipped file itself is tested in citydata.test.ts.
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
  type CityEntry,
} from "./cities";

const city = (name: string, ascii: string, region: string, country: string, lat: number, lon: number, tz: string): CityEntry =>
  ({ name, ascii, region, country, lat, lon, tz });

/** Most populous first, as the shipped list is. */
const SAMPLE: readonly CityEntry[] = [
  city("New York City", "", "New York", "US", 40.71, -74.01, "America/New_York"),
  city("Fort Worth", "", "Texas", "US", 32.75, -97.33, "America/Chicago"),
  city("Zürich", "zuerich", "Zurich", "CH", 47.37, 8.55, "Europe/Zurich"),
  city("Springfield", "", "Missouri", "US", 37.22, -93.3, "America/Chicago"),
  city("Springfield", "", "Illinois", "US", 39.8, -89.64, "America/Chicago"),
];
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

describe("folding", () => {
  it("is what the index searches by", () => {
    expect(fold("  Zürich ")).toBe("zurich");
  });
  it("a city is found by its own spelling, its folded one and GeoNames' ASCII one", () => {
    for (const typed of ["zür", "zur", "zuer", "ZUERICH"]) expect(index.search(typed)[0]?.name).toBe("Zürich");
  });
  it("results carry the city alone, not how else it may be typed", () => {
    expect(index.search("zur")[0]).toEqual({
      name: "Zürich", region: "Zurich", country: "CH", lat: 47.37, lon: 8.55, tz: "Europe/Zurich",
    });
  });
});
