// The ground: one byte per pixel, 1 for earth and 0 for air. It is made from
// the game's seed (hills from smooth integer noise, islands sinking into the
// creek at the edges, maybe a channel between them, caves and a floating
// ledge or two), and explosions dig round craters out of it.

import { WATER_Y, WORLD_H, WORLD_W } from './config';
import { div, isqrt } from './fixed';
import { range, type Rng } from './rng';

export type Terrain = { w: number; h: number; cells: Uint8Array };

/** How far from each edge the land starts sinking. */
const EDGE = 240;
/** Open water between the edge and the land. */
const SHORE = 70;

export function solid(terrain: Terrain, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= terrain.w || y >= terrain.h) return false;
  return terrain.cells[y * terrain.w + x] === 1;
}

/** Digs a disc of radius r around (cx, cy), in pixels. */
export function carve(terrain: Terrain, cx: number, cy: number, r: number) {
  fillDisc(terrain, cx, cy, r, 0);
}

function fillDisc(terrain: Terrain, cx: number, cy: number, r: number, value: 0 | 1) {
  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= terrain.h) continue;
    const half = isqrt(r * r - dy * dy);
    const from = Math.max(0, cx - half);
    const to = Math.min(terrain.w - 1, cx + half);
    if (from > to) continue;
    terrain.cells.fill(value, y * terrain.w + from, y * terrain.w + to + 1);
  }
}

/** Fills an ellipse with half-axes a and b, in pixels. */
function fillEllipse(terrain: Terrain, cx: number, cy: number, a: number, b: number) {
  for (let dy = -b; dy <= b; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= terrain.h) continue;
    // x^2/a^2 + y^2/b^2 <= 1  =>  |x| <= a * sqrt(b^2 - y^2) / b
    const half = div(a * isqrt(b * b - dy * dy), b);
    const from = Math.max(0, cx - half);
    const to = Math.min(terrain.w - 1, cx + half);
    if (from <= to) terrain.cells.fill(1, y * terrain.w + from, y * terrain.w + to + 1);
  }
}

/** Smooth noise along x: random heights every `wavelength` px, eased between. */
function noise(rng: Rng, length: number, wavelength: number, amplitude: number): Int32Array {
  const points = div(length, wavelength) + 2;
  const heights = Array.from({ length: points }, () => range(rng, -amplitude, amplitude));
  const out = new Int32Array(length);
  for (let x = 0; x < length; x++) {
    const i = div(x, wavelength);
    const t = div((x % wavelength) * 1024, wavelength);
    // smoothstep, times 1024
    const s = div(t * t * (3 * 1024 - 2 * t), 1024 * 1024);
    out[x] = heights[i] + div((heights[i + 1] - heights[i]) * s, 1024);
  }
  return out;
}

/** The surface height of each column before caves and ledges. */
function surfaceOf(rng: Rng, w: number): Int32Array {
  const layers = [noise(rng, w, 640, 150), noise(rng, w, 260, 80), noise(rng, w, 90, 28), noise(rng, w, 34, 8)];
  const base = 470;
  const surface = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let y = base;
    for (const layer of layers) y -= layer[x];
    // The islands sink into the creek at both edges: eased down to below the water.
    const edge = Math.min(x, w - 1 - x);
    const floor = WATER_Y + 40;
    if (edge < EDGE && y < floor) {
      const k = Math.min(1024, div((EDGE - edge) * 1024, EDGE - SHORE));
      y += div((floor - y) * k * k, 1024 * 1024);
    }
    surface[x] = y;
  }

  // Sometimes a channel of water splits the land in two.
  if (range(rng, 0, 2) === 0) {
    const cx = range(rng, div(w * 3, 8), div(w * 5, 8));
    const half = range(rng, 26, 46);
    for (let x = cx - half * 3; x <= cx + half * 3; x++) {
      if (x < 0 || x >= w) continue;
      const d = Math.abs(x - cx);
      const floor = WATER_Y + 24;
      if (d <= half) surface[x] = Math.max(surface[x], floor);
      else {
        // Eased banks from the channel up to the land.
        const k = div((half * 3 - d) * 1024, half * 2);
        surface[x] = Math.max(surface[x], surface[x] + div((floor - surface[x]) * k * k, 1024 * 1024));
      }
    }
  }

  for (let x = 0; x < w; x++) surface[x] = Math.max(130, Math.min(WORLD_H, surface[x]));
  return surface;
}

export function makeTerrain(rng: Rng, w = WORLD_W, h = WORLD_H): Terrain {
  const terrain: Terrain = { w, h, cells: new Uint8Array(w * h) };
  const surface = surfaceOf(rng, w);
  for (let x = 0; x < w; x++) {
    for (let y = surface[x]; y < h; y++) terrain.cells[y * w + x] = 1;
  }

  // Floating ledges.
  const ledges = range(rng, 0, 2);
  for (let i = 0; i < ledges; i++) {
    const cx = range(rng, 260, w - 260);
    const cy = range(rng, 190, 330);
    if (cy > surface[cx] - 90) continue;
    fillEllipse(terrain, cx, cy, range(rng, 50, 90), range(rng, 10, 16));
  }

  // Caves: a short wandering tunnel under the surface.
  const caves = range(rng, 2, 4);
  for (let i = 0; i < caves; i++) {
    let cx = range(rng, 200, w - 200);
    let cy = surface[cx] + range(rng, 50, 140);
    const steps = range(rng, 3, 6);
    for (let s = 0; s < steps; s++) {
      const r = range(rng, 16, 30);
      if (cy + r < WATER_Y - 20) carve(terrain, cx, cy, r);
      cx += range(rng, -40, 40);
      cy += range(rng, -14, 14);
    }
  }

  return terrain;
}

/** The highest earth pixel in column x at or below y, or -1. */
export function groundBelow(terrain: Terrain, x: number, y: number): number {
  for (let row = Math.max(0, y); row < terrain.h; row++) if (solid(terrain, x, row)) return row;
  return -1;
}
