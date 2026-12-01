// The simulation's random numbers: mulberry32 on 32-bit integers (Math.imul),
// seeded from the game id with FNV-1a. The state is one number in the world,
// so a copy of the world carries its random numbers along.

/** FNV-1a of a string, as an unsigned 32-bit integer. */
export function hashString(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export type Rng = { s: number };

/** The next unsigned 32-bit number. */
export function next(rng: Rng): number {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** A whole number from min to max, both included. */
export function range(rng: Rng, min: number, max: number): number {
  return min + (next(rng) % (max - min + 1));
}
