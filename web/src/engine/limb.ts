interface Direction {
  readonly altitude: number;
  readonly azimuth: number;
}

/** Project the Sun onto the Moon’s local tangent plane. Increasing azimuth
 * points right and increasing altitude points up. Use geometric topocentric
 * directions, since refraction of a low Sun does not change the lighting. */
export function brightLimb(moon: Direction, sun: Direction): number {
  const rad = Math.PI / 180;
  const m = moon.altitude * rad;
  const s = sun.altitude * rad;
  const delta = (sun.azimuth - moon.azimuth) * rad;
  const right = Math.cos(s) * Math.sin(delta);
  const up = Math.cos(m) * Math.sin(s) - Math.sin(m) * Math.cos(s) * Math.cos(delta);
  // At exact conjunction or opposition there is no preferred limb.
  return Math.hypot(right, up) < 1e-12 ? 0 : Math.atan2(-up, right);
}
