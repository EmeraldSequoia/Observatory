import { describe, expect, it, vi } from "vitest";
import { screenAction, toggleScreen } from "./fullscreen";

const browser = () => ({
  fullscreenEnabled: true, fullscreenElement: null as Element | null,
  documentElement: { requestFullscreen: vi.fn(async () => {}) },
  exitFullscreen: vi.fn(async () => {}),
});

describe("fullscreen", () => {
  it("does not advertise an unavailable action", async () => {
    const host = browser();
    host.fullscreenEnabled = false;
    expect(screenAction(host)).toBeNull();
    expect(await toggleScreen(host)).toMatch(/unavailable/);
    expect(host.documentElement.requestFullscreen).not.toHaveBeenCalled();
  });
  it("follows browser state even when Escape changes it", async () => {
    const host = browser();
    expect(await toggleScreen(host)).toBe("");
    expect(host.documentElement.requestFullscreen).toHaveBeenCalledOnce();
    expect(screenAction(host)).toBe("Enter fullscreen");
    host.fullscreenElement = {} as Element;
    expect(screenAction(host)).toBe("Exit fullscreen");
    await toggleScreen(host);
    expect(host.exitFullscreen).toHaveBeenCalledOnce();
    host.fullscreenElement = null;
    expect(screenAction(host)).toBe("Enter fullscreen");
  });
  it("announces a refusal", async () => {
    const host = browser();
    host.documentElement.requestFullscreen.mockRejectedValueOnce(new Error());
    expect(await toggleScreen(host)).toMatch(/declined/);
    expect(screenAction(host)).toBe("Enter fullscreen");
  });
});
