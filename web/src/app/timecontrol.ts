/**
 * REQ-005 — time-travel stepping semantics (WI-006).
 *
 * Re-specified from EOClock.mm:440-493,680-758 (per PLAN.md debt finding 4):
 * the legacy 300-line button-branch chains reduce to this table. Calendar
 * units step by calendar (preserving wall-clock time across DST), fixed
 * units step by exact milliseconds, and month/year steps CLAMP the
 * day-of-month (Jan 31 + 1 month = Feb 28/29, never Mar 2-3).
 */

import { nextEventOf, type EventBody, type HorizonEventKind } from "../engine/events";
import { quarterMoon } from "../engine/quarters";
import { civil, civilInstant } from "../engine/civil";

export type StepUnit = "second" | "minute" | "hour" | "day" | "phase" | "month" | "year" | "century";

export type StepDirection = 1 | -1;

/** Days in a month of the proleptic Gregorian calendar (zone-free). */
const daysInMonth = (year: number, monthIndex: number): number => {
  const d = new Date(0);
  d.setUTCFullYear(year, monthIndex + 1, 0);
  return d.getUTCDate();
};

/** Step by calendar in the zone in use (DEC-060), keeping the wall-clock time. */
function stepCalendar(unixMillis: number, years: number, months: number, days: number): number {
  const base = civil(unixMillis);
  const targetYear = base.year + years;
  const targetMonthRaw = base.month + months;
  // Normalize month overflow ourselves so we can clamp the day afterwards.
  const targetYearAdj = targetYear + Math.floor(targetMonthRaw / 12);
  const targetMonth = ((targetMonthRaw % 12) + 12) % 12;
  const clampedDay = Math.min(base.day, daysInMonth(targetYearAdj, targetMonth));
  // The day step rides the constructor's own overflow, as setDate did.
  return civilInstant(
    targetYearAdj, targetMonth, clampedDay + days,
    base.hour, base.minute, base.second, base.millisecond,
  );
}

/** Step a timestamp by one unit in the given direction. */
export function stepTime(unixMillis: number, unit: StepUnit, dir: StepDirection): number {
  const base = unixMillis;
  switch (unit) {
    case "second":
      return unixMillis + dir * 1000;
    case "minute":
      return unixMillis + dir * 60000;
    case "hour":
      return unixMillis + dir * 3600000;
    case "phase":
      // The next (or previous) true quarter moon, not a mean 7.38-day jump:
      // the label promises the event, so the step lands on it (DEC-057).
      return quarterMoon(unixMillis, dir);
    case "day":
      return stepCalendar(base, 0, 0, dir);
    case "month":
      return stepCalendar(base, 0, dir, 0);
    case "year":
      return stepCalendar(base, dir, 0, 0);
    case "century":
      return stepCalendar(base, dir * 100, 0, 0);
  }
}

/** What a jump can go to: the sun's or a naked-eye planet's next event. */
export type JumpBody = EventBody;
export type JumpKind = HorizonEventKind;

/**
 * The jumps on the sun bay and a planet's open row (DEC-057, amended
 * 2026-12-04): the first `kind` event of `body` strictly after the displayed
 * instant, or null when there is none within the engine's window of a year.
 * A forward-only move by design: the readouts it sits on already hold the
 * displayed day still, and DAY ‹ is the way back.
 */
export function jumpTime(
  unixMillis: number,
  body: JumpBody,
  kind: JumpKind,
  lat: number,
  lon: number,
): number | null {
  const at = nextEventOf(body, kind, lat, lon, unixMillis);
  // Land on the first whole second after the event, not on it: the date line
  // shows seconds, and the countdown searches from the dial's instant, so a
  // landing a fraction before the engine's own answer read "Sunset in 0m"
  // under a dial already at sunset. A second later the event has happened,
  // the bay still names it, and the countdown is to the next one.
  return at === null ? null : Math.floor(at / 1000) * 1000 + 1000;
}

/** The words for a jump that found nothing to go to, said where it was pressed. */
export function noJumpWords(body: JumpBody, kind: JumpKind): string {
  const what = kind === "rise" ? "rise" : kind === "set" ? "set" : "climb above the horizon";
  return `${body} does not ${what} here in the coming year.`;
}

/**
 * What a "does not rise" note was true of (Sol's review of #57, DEC-038): the
 * station, and the displayed instant as the viewer set it, an offset while
 * live and a pin while held. The live clock moving on leaves both alone, so a
 * note survives the ticking second; a new station, SET TIME, a step, NOW, a
 * scrub or a freeze changes one, and the note no longer answers anything.
 */
export interface JumpContext {
  readonly lat: number;
  readonly lon: number;
  readonly offsetMillis: number;
  readonly frozenAt: number | null;
}

/** True when a note made in `noted` is stale in `now`; no note is never stale. */
export function jumpNoteStale(noted: JumpContext | null, now: JumpContext): boolean {
  return noted !== null && (noted.lat !== now.lat || noted.lon !== now.lon
    || noted.offsetMillis !== now.offsetMillis || noted.frozenAt !== now.frozenAt);
}

/** Display order and labels for the control strip, finest first. The second
 * and the minute are on the rail because Parker asked for them there
 * (REQ-017): "I still need to be able to move the time by the minutes and
 * possibly seconds in the area with the back and forward buttons." */
export const STEP_UNITS: readonly { readonly unit: StepUnit; readonly label: string }[] = [
  { unit: "second", label: "SEC" },
  { unit: "minute", label: "MIN" },
  { unit: "hour", label: "HOUR" },
  { unit: "day", label: "DAY" },
  { unit: "phase", label: "PHASE" },
  { unit: "month", label: "MONTH" },
  { unit: "year", label: "YEAR" },
  { unit: "century", label: "CENT" },
] as const;
