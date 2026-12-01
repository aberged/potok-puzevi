// Whole-number arithmetic for the simulation. Positions and speeds are in
// units of 1/256 of a pixel (FP), and nothing in the simulation is a fraction:
// every client must reach the very same numbers, and plain integers in a
// double are exact up to 2^53. Products can pass 32 bits, so division goes
// through Math.trunc and never through `| 0`.

/** Units per pixel. */
export const FP = 256;

/** Whole-number division, rounding toward zero. */
export function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** The pixel a position in units falls in. */
export function px(units: number): number {
  return Math.floor(units / FP);
}

/** floor(sqrt(n)) for a whole n >= 0, exact whatever Math.sqrt returns. */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function abs(value: number): number {
  return value < 0 ? -value : value;
}
