import { describe, expect, it } from "vitest";
import { readView, shareFragment, type SharedView } from "./share";

const base: SharedView = {
  at: Date.UTC(2026, 5, 21, 12), mode: "planets", target: "Mars", midnight: true,
};
const hash = shareFragment(base)!;

describe("DEC-064 shared views", () => {
  it("shares the target and instant without a station", () => {
    expect(readView(hash)).toEqual(base);
    expect(hash).not.toMatch(/lat=|lon=|tz=/);
  });
  it("keeps a known constellation", () => {
    const view = { ...base, mode: "constellations", target: "Canis Major" } as const;
    expect(readView(shareFragment(view)!)).toEqual(view);
  });
  it("only discloses an area, never a city label or precise station", () => {
    const station = { lat: 35.67891, lon: 139.71234, tz: "Asia/Tokyo", city: "My home" };
    const fragment = shareFragment({ ...base, station })!;
    expect(fragment).not.toMatch(/home|67891|71234/);
    expect(readView(fragment)?.station).toEqual({ lat: 35.7, lon: 139.7, tz: "Asia/Tokyo", city: "Shared area" });
  });
  it.each(["&at=0", "&extra=1", "&lat=9", "&tz=UTC", "&lat=0.0&lon=0.0&tz=Bad",
    "&lat=90.1&lon=0.0&tz=UTC", "&lat=0.0&lon=-180.1&tz=UTC", "&lat=1.234&lon=1.0&tz=UTC",
    "&lon=" + "0".repeat(400)])("rejects malformed fields %s", suffix => {
    expect(readView(hash + suffix)).toBeNull();
  });
  it("rejects invalid instants, targets and modes", () => {
    for (const h of [hash.replace("Mars", "../foo"), hash.replace("planets", "bogus"),
      hash.replace(/at=\d+/, "at=999999999999"), hash.replace("top=0", "top=5")]) {
      expect(readView(h)).toBeNull();
    }
    expect(shareFragment({ ...base, at: NaN })).toBeNull();
  });
});
