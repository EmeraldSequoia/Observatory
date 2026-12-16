/** The browser is the source of truth, including when the viewer exits via Escape. */
export interface FullscreenHost {
  readonly fullscreenEnabled?: boolean;
  readonly fullscreenElement?: Element | null;
  readonly documentElement: Pick<HTMLElement, "requestFullscreen">;
  exitFullscreen(): Promise<void>;
}
export type ScreenAction = "Enter fullscreen" | "Exit fullscreen" | null;

export function screenAction(host: FullscreenHost): ScreenAction {
  if (host.fullscreenElement) return "Exit fullscreen";
  return host.fullscreenEnabled && typeof host.documentElement.requestFullscreen === "function" &&
    typeof host.exitFullscreen === "function" ? "Enter fullscreen" : null;
}

export async function toggleScreen(host: FullscreenHost): Promise<string> {
  const action = screenAction(host);
  if (!action) return "Fullscreen is unavailable in this browser.";
  try {
    if (action === "Exit fullscreen") await host.exitFullscreen();
    else await host.documentElement.requestFullscreen();
    return "";
  } catch {
    return action === "Exit fullscreen" ? "Use your browser’s controls to exit fullscreen."
      : "The browser declined fullscreen. You can keep observing here.";
  }
}
