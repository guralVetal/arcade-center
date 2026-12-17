/**
 * Deterministic math for the Pinball simulation.
 *
 * The backend replays every game from the input log, and pinball is chaotic: a difference in the
 * last bit of one number grows into a different game within seconds. ECMAScript guarantees
 * IEEE-754 results for `+ − × ÷` and `Math.sqrt` (and forbids fused multiply-add), but leaves
 * `Math.sin`, `Math.cos`, `Math.atan2`, `Math.pow`, `Math.hypot` … implementation-defined — a
 * browser and Node may disagree in the last bit. So the simulation uses only the exact
 * operations above; sine and cosine are polynomials evaluated with them.
 */

export const PI = Math.PI;
const HALF_PI = PI / 2;
const TWO_PI = PI * 2;

/** sin(x) from a degree-13 Taylor polynomial after reduction to [−π/2, π/2] (error < 1e-9). */
export function dsin(x: number): number {
  let a = x - TWO_PI * Math.floor((x + PI) / TWO_PI);
  if (a > HALF_PI) a = PI - a;
  else if (a < -HALF_PI) a = -PI - a;
  const a2 = a * a;
  return a * (1 + a2 * (-1 / 6 + a2 * (1 / 120 + a2 * (-1 / 5040 + a2 * (1 / 362880 + a2 * (-1 / 39916800 + a2 * (1 / 6227020800)))))));
}

export const dcos = (x: number): number => dsin(x + HALF_PI);

export interface Vec {
  x: number;
  y: number;
}

export const len = (x: number, y: number): number => Math.sqrt(x * x + y * y);

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Unit vector of (x, y); (0, −1) for a zero vector. */
export function unit(x: number, y: number): Vec {
  const l = len(x, y);
  return l > 1e-9 ? { x: x / l, y: y / l } : { x: 0, y: -1 };
}

/** Closest point on segment a→b to p, with its parameter u ∈ [0, 1]. */
export function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): { x: number; y: number; u: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let u = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  u = clamp(u, 0, 1);
  return { x: ax + dx * u, y: ay + dy * u, u };
}
