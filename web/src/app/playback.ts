import type { StepUnit } from "./timecontrol";

export function playbackUnit(value: string): StepUnit {
  switch (value) {
    case "minute": case "hour": case "day": case "month": case "year": return value;
    default: return "hour";
  }
}

export function midnightUp(value: string | null): boolean {
  return value === "midnight";
}

/** Inverse of a half turn in dial-centred coordinates. */
export function orientedPoint(x: number, y: number, midnight: boolean) {
  return midnight ? { x: -x, y: -y } : { x, y };
}

/** One timer owns either a held arrow or deliberate hands-free playback. */
export function playback(win: Window, changed: (direction: number) => void) {
  let timer: number | undefined;
  let direction = 0;
  const stop = (): void => {
    win.clearTimeout(timer);
    timer = undefined;
    direction = 0;
    changed(0);
  };
  const repeat = (step: () => boolean, delay: number): void => {
    if (step()) timer = win.setTimeout(() => repeat(step, delay), delay);
    else stop();
  };
  function play(dir: 1 | -1, step: () => boolean): void {
    const pause = dir === direction;
    stop();
    if (pause) return;
    direction = dir;
    changed(dir);
    repeat(step, win.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1500 : 700);
  }
  function arrow(button: HTMLElement, step: () => boolean): void {
    let pointer: number | null = null;
    let repeated = false;
    button.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      stop();
      pointer = e.pointerId;
      repeated = false;
      button.setPointerCapture(pointer);
      timer = win.setTimeout(() => {
        repeated = true;
        repeat(step, 250);
      }, 450);
    });
    const end = (e: PointerEvent): void => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      stop();
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      button.addEventListener(type, end);
    }
    button.addEventListener("click", (e) => {
      if (!repeated || e.detail === 0) step();
      repeated = false;
    });
  }
  win.addEventListener("blur", stop);
  win.document.addEventListener("visibilitychange", stop);
  return { arrow, play, stop };
}
