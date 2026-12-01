// How a snail moves: it crawls along the ground and climbs small steps, jumps,
// falls, lands (and a hard landing hurts), and drowns in the creek. A snail is
// a round body of radius SNAIL_R, tested against the ground at a dozen points
// on its rim.

import { CLIMB, FALL_DAMAGE_PER, GRAVITY, JUMP_VX, JUMP_VY, MAX_FALL, SAFE_LANDING, WALK_EVERY, WATER_Y } from './config';
import { abs, div, FP, px } from './fixed';
import { solid } from './terrain';
import { emit, type Snail, type World } from './world';

/** Points on a snail's rim, in pixels from its middle. */
const RIM: [number, number][] = [
  [0, 6], [-3, 5], [3, 5],
  [-5, 3], [5, 3], [-6, 0], [6, 0], [-5, -3], [5, -3],
  [-3, -5], [3, -5], [0, -6],
];

/** A snail fits with its middle at pixel (x, y). */
export function free(world: Pick<World, 'terrain'>, x: number, y: number): boolean {
  for (const [ox, oy] of RIM) if (solid(world.terrain, x + ox, y + oy)) return false;
  return true;
}

export function supported(world: World, s: Snail): boolean {
  return !free(world, px(s.x), px(s.y) + 1);
}

/** One step of crawling toward `dir`, climbing or stepping down small steps. */
export function crawl(world: World, s: Snail, dir: 1 | -1) {
  s.facing = dir;
  s.walk += 1;
  if (s.walk < WALK_EVERY) return;
  s.walk = 0;

  const x = px(s.x);
  const y = px(s.y);
  let ny = -1;
  for (let k = 0; k <= CLIMB; k++) {
    if (free(world, x + dir, y - k)) {
      ny = y - k;
      break;
    }
  }
  if (ny < 0) return;

  const nx = x + dir;
  for (let k = 0; k < CLIMB && free(world, nx, ny + 1); k++) ny++;
  s.x = nx * FP;
  s.y = ny * FP;
  if (free(world, nx, ny + 1)) {
    // Off an edge: it slides over and falls.
    s.grounded = false;
    s.vx = dir * 64;
    s.vy = 0;
  }
}

export function jump(s: Snail) {
  s.grounded = false;
  s.walk = 0;
  s.vx = s.facing * JUMP_VX;
  s.vy = JUMP_VY;
}

/** One tick of a snail's own physics: falling, landing, drowning. */
export function stepSnail(world: World, index: number) {
  const s = world.snails[index];
  if (!s.alive) return;

  if (s.grounded) {
    if (!supported(world, s)) {
      // The ground under it is gone.
      s.grounded = false;
      s.vx = 0;
      s.vy = 0;
    } else return;
  }

  // Stuck in the ground (it should not happen): rise out of it.
  if (!free(world, px(s.x), px(s.y))) {
    for (let k = 1; k <= 12; k++) {
      if (free(world, px(s.x), px(s.y) - k)) {
        s.y -= k * FP;
        break;
      }
    }
  }

  s.vy = Math.min(s.vy + GRAVITY, MAX_FALL);
  const steps = Math.max(1, div(Math.max(abs(s.vx), abs(s.vy)) + FP - 1, FP));
  const sx = s.x;
  const sy = s.y;
  for (let i = 1; i <= steps; i++) {
    const nx = sx + div(s.vx * i, steps);
    const ny = sy + div(s.vy * i, steps);
    if (free(world, px(nx), px(ny))) {
      s.x = nx;
      s.y = ny;
      continue;
    }
    if (free(world, px(nx), px(s.y))) {
      // Blocked from above or below.
      s.x = nx;
      hitVertical(world, index);
    } else if (free(world, px(s.x), px(ny))) {
      // Blocked at the side: bounce back a little.
      s.y = ny;
      s.vx = -div(s.vx, 3);
    } else {
      s.vx = 0;
      hitVertical(world, index);
    }
    break;
  }

  if (px(s.y) > WATER_Y) {
    s.alive = false;
    s.hp = 0;
    emit(world, { k: 'splash', x: px(s.x) });
    emit(world, { k: 'die', snail: index });
  }
}

function hitVertical(world: World, index: number) {
  const s = world.snails[index];
  if (s.vy > 0) {
    if (s.vy > SAFE_LANDING) {
      const dmg = div(s.vy - SAFE_LANDING, FALL_DAMAGE_PER);
      if (dmg > 0) hurt(world, index, dmg);
    }
    s.grounded = true;
    s.vx = 0;
    s.vy = 0;
    s.walk = 0;
    s.x = px(s.x) * FP;
    s.y = px(s.y) * FP;
  } else s.vy = 0;
}

export function hurt(world: World, index: number, dmg: number) {
  const s = world.snails[index];
  s.hp = Math.max(0, s.hp - dmg);
  emit(world, { k: 'hurt', snail: index, dmg });
}
