/**
 * The dial, spoken.
 *
 * The canvas is a picture; a screen reader gets one sentence of aria-label
 * and nothing else. This module writes the fuller description — where the sun
 * stands, what the moon is doing, when the light changes — as plain prose.
 * It is attached to the canvas via aria-describedby, so a reader reaches it
 * on demand instead of being interrupted by a chattering live region.
 */

/** "east", "southwest" — the eight winds, from a compass azimuth. */
export function compassPoint(azimuthDeg: number): string {
  const POINTS = [
    "north", "northeast", "east", "southeast",
    "south", "southwest", "west", "northwest",
  ] as const;
  const idx = Math.round((((azimuthDeg % 360) + 360) % 360) / 45) % 8;
  return POINTS[idx] as string;
}

/** "E", "SW" — the eight winds, short, for tight rows. */
export function compassAbbrev(azimuthDeg: number): string {
  const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
  const idx = Math.round((((azimuthDeg % 360) + 360) % 360) / 45) % 8;
  return POINTS[idx] as string;
}

/** The ring the viewer lit, as the dial draws it: which planet, whether it is
 * up at this instant, and the hours its ring spans. Null when no ring is lit
 * or the lit planet has no ring to draw today. */
export interface LitRing {
  readonly name: string;
  readonly up: boolean;
  readonly riseHHMM: string;
  readonly setHHMM: string;
}

export interface TranscriptState {
  readonly sunAltitudeDeg: number;
  readonly sunAzimuthDeg: number;
  readonly moonPhaseName: string;
  readonly moonAgeDays: number;
  readonly limbRad?: number;
  /** "05:12" or null in polar conditions. */
  readonly riseHHMM: string | null;
  readonly setHHMM: string | null;
  /** The lit ring, or null; absent means the same as null. */
  readonly lit?: LitRing | null;
}

/** "Saturn's ring is lit, up until 3:00 am." — the rete's one sentence
 * (DEC-053): the dial's most-loved element was the one thing its spoken
 * description never named. A ring not yet risen says when it will be. */
export function litRingSentence(lit: LitRing | null | undefined): string {
  if (lit === null || lit === undefined) return "";
  return lit.up
    ? `${lit.name}'s ring is lit, up until ${lit.setHHMM}.`
    : `${lit.name}'s ring is lit, up from ${lit.riseHHMM} until ${lit.setHHMM}.`;
}

/** "Jupiter · up until 4:35 am" — the lit ring echoed in plain words under
 * the dial (DEC-055), for a viewer who lit a ring and wants it named. The
 * same facts as `litRingSentence`, in the ledger's own shape (parts joined
 * by " · ", so the shell wraps it only at the separator). A lit planet with
 * no ring on this date is said so, not left blank; nothing lit is "". */
export function ringEchoLine(name: string | null, lit: LitRing | null): string {
  if (name === null) return "";
  if (lit === null) return `${name} · no ring today`;
  return lit.up
    ? `${name} · up until ${lit.setHHMM}`
    : `${name} · up from ${lit.riseHHMM} until ${lit.setHHMM}`;
}

/** One paragraph a screen reader can speak about the sky right now. */
export function transcript(s: TranscriptState): string {
  const sun =
    s.sunAltitudeDeg >= 0
      ? `The sun is up, ${Math.round(s.sunAltitudeDeg)} degrees above the horizon in the ${compassPoint(s.sunAzimuthDeg)}.`
      : s.sunAltitudeDeg > -6
        ? "The sun has just set; the sky is in twilight."
        : "The sun is down and the sky is dark.";
  const light =
    s.riseHHMM === null || s.setHHMM === null
      ? "There is no sunrise or sunset at this station today."
      : `Sunrise at ${s.riseHHMM}, sunset at ${s.setHHMM}.`;
  const directions = ["right", "lower right", "down", "lower left", "left", "upper left", "up", "upper right"];
  const limb = s.limbRad === undefined ? "" :
    " Its bright side faces " + directions[(Math.round(s.limbRad * 4 / Math.PI) + 8) % 8] + " with the sky overhead at the top.";
  const moon = `The moon is a ${s.moonPhaseName}, ${s.moonAgeDays.toFixed(1)} days old.` + limb;
  const ring = litRingSentence(s.lit);
  return ring === "" ? `${sun} ${light} ${moon}` : `${sun} ${light} ${moon} ${ring}`;
}
