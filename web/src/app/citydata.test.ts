/**
 * DEC-060 — the city file: what the check accepts, what it refuses, how a
 * failed fetch ends, and that the shipped file is the one the credits name.
 */
import { describe, expect, it } from "vitest";
import { cityIndex, fold } from "./cities";
import { CITY_FILE, loadCities, MAX_FILE_CHARS, parseCities } from "./citydata";
import { isKnownZone } from "../engine/civil";

const raw = (pattern: Record<string, unknown>, key: string): string => pattern[key] as string;
const shipped = raw(import.meta.glob("../../public/cities/cities.json", {
  eager: true, query: "?raw", import: "default",
}), "../../public/cities/cities.json");
const cityCredit = raw(import.meta.glob("../../public/cities/ATTRIBUTION.md", {
  eager: true, query: "?raw", import: "default",
}), "../../public/cities/ATTRIBUTION.md");
const appCredit = raw(import.meta.glob("../../public/ATTRIBUTION.md", {
  eager: true, query: "?raw", import: "default",
}), "../../public/ATTRIBUTION.md");
const generator = raw(import.meta.glob("../../scripts/build-cities.mjs", {
  eager: true, query: "?raw", import: "default",
}), "../../scripts/build-cities.mjs");

/** A small, valid file; each test breaks one thing in a copy of it. */
const valid = (): Record<string, unknown> => ({
  format: 1,
  source: "test",
  zones: ["America/Chicago", "Europe/Zurich"],
  countries: ["US", "CH"],
  areas: ["Texas|0|0", "Zurich|1|1", "|0|0"],
  cities: ["Fort Worth||0|3275|-9733", "Zürich|zuerich|1|4737|855", "Nowhere||2|-9000|18000"],
});
const broken = (change: (file: Record<string, unknown>) => void): unknown => {
  const file = valid();
  change(file);
  return file;
};
/** The same file with one city row replaced. */
const withCity = (row: unknown): unknown => broken((f) => { f["cities"] = [row]; });
const withArea = (row: unknown): unknown => broken((f) => { f["areas"] = [row]; });

describe("the check a city file must pass", () => {
  it("reads a well-formed file into cities, in order", () => {
    expect(parseCities(valid())).toEqual([
      { name: "Fort Worth", ascii: "", region: "Texas", country: "US", lat: 32.75, lon: -97.33, tz: "America/Chicago" },
      { name: "Zürich", ascii: "zuerich", region: "Zurich", country: "CH", lat: 47.37, lon: 8.55, tz: "Europe/Zurich" },
      { name: "Nowhere", ascii: "", region: "", country: "US", lat: -90, lon: 180, tz: "America/Chicago" },
    ]);
  });
  it("refuses anything that is not the expected object", () => {
    for (const bad of [null, undefined, 7, "text", [], [valid()]]) expect(parseCities(bad)).toBeNull();
    expect(parseCities(broken((f) => { f["format"] = 2; }))).toBeNull();
    expect(parseCities(broken((f) => { f["format"] = "1"; }))).toBeNull();
    expect(parseCities(broken((f) => { delete f["zones"]; }))).toBeNull();
    expect(parseCities(broken((f) => { f["source"] = 5; }))).toBeNull();
    expect(parseCities(broken((f) => { f["source"] = "x".repeat(601); }))).toBeNull();
  });
  it("refuses a field it does not know, inherited names included", () => {
    expect(parseCities(broken((f) => { f["extra"] = []; }))).toBeNull();
    expect(parseCities(JSON.parse(JSON.stringify(valid()).replace('"format":1', '"format":1,"__proto__":{}')))).toBeNull();
  });
  it("refuses lists of the wrong type or past their bounds", () => {
    expect(parseCities(broken((f) => { f["zones"] = "America/Chicago"; }))).toBeNull();
    expect(parseCities(broken((f) => { f["cities"] = [["Fort Worth", "", 0, 3275, -9733]]; }))).toBeNull();
    expect(parseCities(broken((f) => { f["zones"] = Array.from({ length: 1001 }, () => "UTC"); }))).toBeNull();
    expect(parseCities(broken((f) => { f["countries"] = Array.from({ length: 401 }, () => "US"); }))).toBeNull();
    expect(parseCities(broken((f) => { f["areas"] = Array.from({ length: 20_001 }, () => "|0|0"); }))).toBeNull();
    expect(parseCities(broken((f) => { f["cities"] = Array.from({ length: 100_001 }, () => "A||0|0|0"); }))).toBeNull();
  });
  it("refuses a plausible zone missing from this runtime", () => {
    expect(parseCities(broken((f) => { f["zones"] = ["Nowhere/X", "Europe/Zurich"]; }))).toBeNull();
  });

  it("refuses a zone or country that is not shaped like one", () => {
    for (const zone of ["", "America/Chicago; DROP", "../etc/passwd", "a/b/c/d/e", "Z".repeat(33), "Europe/Zürich"]) {
      expect(parseCities(broken((f) => { f["zones"] = [zone, "Europe/Zurich"]; }))).toBeNull();
    }
    for (const country of ["", "us", "USA", "U", "U1"]) {
      expect(parseCities(broken((f) => { f["countries"] = [country, "CH"]; }))).toBeNull();
    }
  });
  it("refuses an area whose indices do not point into the lists", () => {
    for (const area of ["Texas|0", "Texas|0|0|0", "Texas|2|0", "Texas|0|2", "Texas|-1|0", "Texas|0|0.5",
      "Texas|0|1e0", "Texas| 0|0", "Texas||0", `${"x".repeat(81)}|0|0`, "Tex\u0000as|0|0", 5]) {
      expect(parseCities(withArea(area))).toBeNull();
    }
  });
  it("refuses a city row with a bad name, index or position", () => {
    for (const city of [
      "Fort Worth||0|3275", "Fort Worth||0|3275|-9733|1", "||0|3275|-9733", "Fort Worth||3|3275|-9733",
      "Fort Worth||-1|3275|-9733", "Fort Worth||0x1|3275|-9733", "Fort Worth||1234567|3275|-9733",
      "Fort Worth||0|9001|-9733", "Fort Worth||0|-9001|-9733", "Fort Worth||0|3275|18001",
      "Fort Worth||0|3275|-18001", "Fort Worth||0|32.75|-9733", "Fort Worth||0||-9733",
      "Fort Worth||0|NaN|-9733", "Fort Worth||0|3275|Infinity", "Fort Worth||0|123456|0",
      `${"x".repeat(81)}||0|0|0`, `Fort Worth|${"x".repeat(81)}|0|0|0`, "Fort\tWorth||0|0|0",
      "Fort Worth|fort\nworth|0|0|0", 12,
    ]) {
      expect(parseCities(withCity(city))).toBeNull();
    }
    expect(parseCities(withCity("Fort Worth||0|3275|-9733"))).toHaveLength(1);
  });
  it("one bad row refuses the whole file: a list with holes is never returned", () => {
    expect(parseCities(broken((f) => { (f["cities"] as string[]).push("Fort Worth||9|0|0"); }))).toBeNull();
  });
});

describe("fetching the city file", () => {
  const answer = (body: string, init?: ResponseInit) => () => Promise.resolve(new Response(body, init));

  it("asks for the app's own file, by a relative address", async () => {
    const asked: string[] = [];
    const list = await loadCities(undefined, (url) => {
      asked.push(url);
      return Promise.resolve(new Response(JSON.stringify(valid())));
    });
    expect(asked).toEqual([CITY_FILE]);
    expect(CITY_FILE).toBe("cities/cities.json");
    expect(list?.map((c) => c.name)).toEqual(["Fort Worth", "Zürich", "Nowhere"]);
  });
  it("is null, never a rejection, when the file cannot be had", async () => {
    await expect(loadCities("x", () => Promise.reject(new TypeError("Failed to fetch")))).resolves.toBeNull();
    await expect(loadCities("x", () => { throw new Error("no fetch here"); })).resolves.toBeNull();
    await expect(loadCities("x", answer("not found", { status: 404 }))).resolves.toBeNull();
    await expect(loadCities("x", answer("<!doctype html><title>offline</title>"))).resolves.toBeNull();
    await expect(loadCities("x", answer(""))).resolves.toBeNull();
    await expect(loadCities("x", answer(JSON.stringify(withCity("Fort Worth||7|0|0"))))).resolves.toBeNull();
  });
  it("is null for a file past the size bound, declared or actual", async () => {
    const padded = JSON.stringify(broken((f) => { f["source"] = "x"; })) + " ".repeat(MAX_FILE_CHARS);
    await expect(loadCities("x", answer(padded))).resolves.toBeNull();
    let read = false;
    const declared = new Response(JSON.stringify(valid()), { headers: { "content-length": String(MAX_FILE_CHARS + 1) } });
    Object.defineProperty(declared, "text", { value: () => { read = true; return Promise.resolve("{}"); } });
    await expect(loadCities("x", () => Promise.resolve(declared))).resolves.toBeNull();
    expect(read).toBe(false);
  });
});

describe("the shipped list (GeoNames, CC BY 4.0)", () => {
  const cities = parseCities(JSON.parse(shipped)) ?? [];
  const real = cityIndex(cities);

  it("passes its own check and holds the stated 12,109 cities, none dropped", () => {
    expect(shipped.length).toBeLessThan(MAX_FILE_CHARS / 4);
    expect(real.size).toBe(12109);
    expect((JSON.parse(shipped) as { cities: unknown[] }).cities).toHaveLength(12109);
  });
  it("every zone is one this browser knows", () => {
    const zones = new Set(cities.map((c) => c.tz));
    expect(zones.size).toBe(284);
    for (const z of zones) expect(isKnownZone(z)).toBe(true);
  });
  it("finds well-known cities with their zones", () => {
    const fw = real.search("fort worth")[0];
    expect([fw?.name, fw?.region, fw?.country, fw?.tz]).toEqual(["Fort Worth", "Texas", "US", "America/Chicago"]);
    expect(real.search("tokyo")[0]?.tz).toBe("Asia/Tokyo");
    expect(real.search("auckland")[0]?.tz).toBe("Pacific/Auckland");
    expect(real.search("sao paulo")[0]?.name).toBe("São Paulo");
    // GeoNames' own ASCII spelling still finds a city folding alone would not.
    expect(real.search("lueliang")[0]?.name).toBe("Lüliang");
    expect(real.search("luliang").map((c) => c.name)).toContain("Lüliang");
  });
  it("the most populous match comes first", () => {
    expect(cities[0]?.name).toBe("Shanghai");
    expect(real.search("london")[0]?.country).toBe("GB");
    expect(real.search("paris")[0]?.country).toBe("FR");
  });
  it("keeps an ASCII spelling only where folding the name does not give it", () => {
    expect(cities.filter((c) => c.ascii !== "" && c.ascii === fold(c.name))).toEqual([]);
    expect(cities.filter((c) => c.ascii !== "").length).toBeGreaterThan(100);
  });
  it("is written a city to a line, so no line is too long to diff or review", () => {
    const lines = shipped.split(/\r?\n/);
    expect(lines.length).toBeGreaterThan(12109);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(400);
  });
});

describe("the credits name the very file that ships", () => {
  const sha256 = async (text: string): Promise<string> => {
    // The file is LF in git; a Windows checkout may hand it over as CRLF.
    const bytes = new TextEncoder().encode(text.replace(/\r\n/g, "\n"));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
  const pin = (name: string): string => new RegExp(`const ${name} = "([0-9a-f]+)"`).exec(generator)?.[1] ?? "";

  it("both attribution files carry the shipped file's SHA-256", async () => {
    const hash = await sha256(shipped);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(cityCredit).toContain(hash);
    expect(appCredit).toContain(hash);
  });
  it("both name the upstream input the generator is pinned to", () => {
    expect(pin("SOURCE_COMMIT")).toMatch(/^[0-9a-f]{40}$/);
    expect(pin("SOURCE_SHA256")).toMatch(/^[0-9a-f]{64}$/);
    for (const credit of [cityCredit, appCredit]) {
      expect(credit).toContain(pin("SOURCE_COMMIT"));
      expect(credit).toContain(pin("SOURCE_SHA256"));
      expect(credit).toContain("https://github.com/EmeraldSequoia/chronometer-web");
      expect(credit).toContain("CC BY 4.0");
    }
  });
});
