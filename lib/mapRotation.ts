// Rotation math for the map's rotate control. Angles are MapLibre bearings:
// degrees, 0 = north up, positive = the view turned clockwise (so the map's
// content appears turned counter-clockwise).

/** Which way the map's content turns on screen. */
export type TurnDirection = "cw" | "ccw";

// Bearings within this many degrees of a quarter count as on it, so float
// noise (89.9999°) doesn't make an arrow press skip a quarter.
const QUARTER_EPSILON = 0.5;

/** Map any angle into MapLibre's (-180, 180] bearing range. */
export function normalizeBearing(deg: number): number {
  const b = ((deg % 360) + 360) % 360;
  return b > 180 ? b - 360 : b;
}

/**
 * The bearing one quarter turn away in `dir`. From an off-axis bearing it snaps
 * to the next quarter instead of adding 90°, so the arrows always land on a
 * clean north / east / south / west-up orientation.
 */
export function quarterTurn(bearing: number, dir: TurnDirection): number {
  const next =
    dir === "ccw"
      ? Math.floor((bearing + QUARTER_EPSILON) / 90) * 90 + 90
      : Math.ceil((bearing - QUARTER_EPSILON) / 90) * 90 - 90;
  return normalizeBearing(next);
}

/**
 * Screen angle (degrees, 0 = straight up, clockwise positive) of `point` around
 * `center`, in screen coordinates (y grows downward).
 */
export function screenAngle(
  center: { x: number; y: number },
  point: { x: number; y: number },
): number {
  return (Math.atan2(point.x - center.x, center.y - point.y) * 180) / Math.PI;
}

const SIDES = ["North", "East", "South", "West"];

/** Human-readable orientation, e.g. "East up (90°)". */
export function describeBearing(bearing: number): string {
  const deg = Math.round(((bearing % 360) + 360) % 360) % 360;
  const side = deg % 90 === 0 ? `${SIDES[deg / 90]} up` : "Rotated";
  return `${side} (${deg}°)`;
}
