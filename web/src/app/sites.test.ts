import { describe, expect, it } from "vitest";
import { openSites } from "./sites";

const tokyo = { lat: 35.68, lon: 139.69, tz: "Asia/Tokyo", city: "Tokyo, Japan" };
function storage(value: string | null = null) {
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
}

describe("saved observing sites (DEC-063)", () => {
  it("round-trips precise locations and their clocks and removes only the chosen one", () => {
    const store = storage();
    openSites(store).save("  School ", tokyo).save("Hill", { lat: 0, lon: -0.00001 });
    const saved = openSites(store);
    expect(saved.sites[0]).toEqual({ name: "School", station: tokyo });
    expect(saved.remove(saved.sites[0]!).sites).toEqual([{ name: "Hill", station: { lat: 0, lon: -0.00001 } }]);
  });

  it("rejects duplicate, empty, oversized and bidi control labels", () => {
    const book = openSites(storage()).save("Field", tokyo);
    for (const name of [" field ", " ", "x".repeat(41), "x\u202e"]) {
      expect(book.save(name, tokyo).sites).toHaveLength(1);
    }
  });

  it("does not clobber another tab's changes", () => {
    const store = storage();
    const stale = openSites(store);
    openSites(store).save("Home", tokyo);
    expect(stale.save("Hill", tokyo).notice).toMatch(/another tab/);
    expect(openSites(store).sites[0]?.name).toBe("Home");
  });

  it("does not report a failed save as persistent", () => {
    const store = { ...storage(), setItem() { throw new Error("quota"); } };
    expect(openSites(store).save("Field", tokyo).notice).toMatch(/Could not/);
  });

  it("refuses invalid data before writing and detects silent storage failure", () => {
    const store = storage();
    const book = openSites(store).save("Home", tokyo);
    expect(book.save("Broken", { lat: NaN, lon: 2 }).notice).toMatch(/Invalid/);
    expect(openSites(store).sites).toEqual(book.sites);
    expect(openSites({ ...store, setItem() {} }).save("Hill", tokyo).notice).toMatch(/Could not confirm/);
  });
  it.each(["{", "[]".repeat(40000), "null", JSON.stringify([{ name: "X", station: { lat: 91, lon: 0 } }]),
    JSON.stringify([{ name: "X", station: { ...tokyo, tz: "Invalid/Zone" } }])])(
    "preserves unreadable storage without using it", (raw) => {
      const store = storage(raw);
      const book = openSites(store).save("Home", tokyo);
      expect(book.available).toBe(false);
      expect(book.sites).toEqual([]);
      expect(book.notice).toMatch(/unavailable/);
      expect(store.getItem()).toBe(raw);
    });
});
