// The weapons: firing them, the flight of what they fire, and explosions.
//
// - Rocket: as many as you like, carried by the wind, goes off when it hits.
// - Grenade: as many as you like, bounces, goes off when its fuse (1-5 s) ends.
// - Dynamite: one per team, dropped at the snail's feet, 5 s, a big blast.
// - Teleport: one per team, moves the snail to a free spot.
// - Skip: ends the turn.

import {
  CHARGE_TICKS,
  GRAVITY,
  MAX_SHOT_SPEED,
  MIN_SHOT_SPEED,
  OWN_SHOT_GRACE,
  PROJECTILE_MAX_AGE,
  SNAIL_R,
  TICKS_PER_SECOND,
  WATER_Y,
} from './config';
import { abs, div, FP, isqrt, px } from './fixed';
import { hurt, free } from './snail';
import { carve, solid } from './terrain';
import { cosDeg, ONE, sinDeg } from './trig';
import { DYNAMITE, emit, GRENADE, ROCKET, SKIP, TELEPORT, type Projectile, type ProjectileKind, type World } from './world';

export type Blast = { r: number; dmg: number; knock: number };

export const BLASTS: Record<ProjectileKind, Blast> = {
  rocket: { r: 34, dmg: 45, knock: 6 * FP },
  grenade: { r: 34, dmg: 45, knock: 6 * FP },
  dynamite: { r: 64, dmg: 75, knock: 9 * FP },
};

/** Weapons fired by holding the button: the longer, the stronger. */
export function charges(weapon: number): boolean {
  return weapon === ROCKET || weapon === GRENADE;
}

/** Weapons whose turn ends at once, without time to crawl away. */
export function endsTurnAtOnce(weapon: number): boolean {
  return weapon === TELEPORT || weapon === SKIP;
}

export function hasAmmo(world: World, team: number, weapon: number): boolean {
  const ammo = world.teams[team]?.ammo[weapon];
  return ammo === -1 || (ammo !== undefined && ammo > 0);
}

/** The speed of a shot charged for `charge` ticks. */
export function shotSpeed(charge: number): number {
  return MIN_SHOT_SPEED + div((MAX_SHOT_SPEED - MIN_SHOT_SPEED) * Math.min(charge, CHARGE_TICKS), CHARGE_TICKS);
}

/** A teleport may land there: inside the world, above the water, in free air. */
export function teleportFits(world: World, x: number, y: number): boolean {
  if (x < SNAIL_R || x >= world.terrain.w - SNAIL_R || y < SNAIL_R || y > WATER_Y - 20) return false;
  return free(world, x, y);
}

/** The active snail fires its weapon. Returns false if nothing happened (no ammo, no target). */
export function fire(world: World): boolean {
  const turn = world.turn;
  const index = turn.snail;
  const s = world.snails[index];
  const weapon = turn.weapon;
  if (!s?.alive || !hasAmmo(world, turn.team, weapon)) return false;

  if (weapon === ROCKET || weapon === GRENADE) {
    const speed = shotSpeed(turn.charge);
    const cos = cosDeg(s.aim);
    const sin = sinDeg(s.aim);
    const dirX = div(s.facing * cos * FP, ONE);
    const dirY = -div(sin * FP, ONE);
    // Out of the snail's rim, so it does not hit the shooter at once.
    const reach = SNAIL_R + 3;
    world.projectiles.push({
      kind: weapon === ROCKET ? 'rocket' : 'grenade',
      x: s.x + dirX * reach,
      y: s.y + dirY * reach,
      vx: div(dirX * speed, FP),
      vy: div(dirY * speed, FP),
      fuse: weapon === GRENADE ? turn.fuse * TICKS_PER_SECOND : -1,
      age: 0,
      owner: index,
    });
  } else if (weapon === DYNAMITE) {
    world.projectiles.push({ kind: 'dynamite', x: s.x, y: s.y, vx: s.facing * 64, vy: -160, fuse: 5 * TICKS_PER_SECOND, age: 0, owner: index });
  } else if (weapon === TELEPORT) {
    const target = turn.target;
    if (!target || !teleportFits(world, target[0], target[1])) return false;
    s.x = target[0] * FP;
    s.y = target[1] * FP;
    s.vx = 0;
    s.vy = 0;
    s.grounded = false;
    emit(world, { k: 'teleport', snail: index });
  }

  const ammo = world.teams[turn.team].ammo;
  if (ammo[weapon] > 0) ammo[weapon] -= 1;
  turn.fired = true;
  turn.charging = false;
  emit(world, { k: 'shot', weapon });
  return true;
}

/** One tick of every projectile. */
export function stepProjectiles(world: World) {
  const keep: Projectile[] = [];
  // A copy: an explosion may not touch the list being walked.
  for (const p of [...world.projectiles]) {
    if (stepProjectile(world, p)) keep.push(p);
  }
  world.projectiles = keep;
}

/** Moves a projectile; false when it is gone. */
function stepProjectile(world: World, p: Projectile): boolean {
  p.age += 1;
  if (p.kind === 'rocket') p.vx += world.turn.wind;
  p.vy += GRAVITY;

  const steps = Math.max(1, div(Math.max(abs(p.vx), abs(p.vy)) + FP - 1, FP));
  const sx = p.x;
  const sy = p.y;
  for (let i = 1; i <= steps; i++) {
    const nx = sx + div(p.vx * i, steps);
    const ny = sy + div(p.vy * i, steps);

    if (p.kind === 'rocket') {
      if (solid(world.terrain, px(nx), px(ny)) || hitsSnail(world, p, nx, ny)) {
        explode(world, nx, ny, BLASTS.rocket);
        return false;
      }
      p.x = nx;
      p.y = ny;
      continue;
    }

    if (!solid(world.terrain, px(nx), px(ny))) {
      p.x = nx;
      p.y = ny;
      continue;
    }
    // A grenade or dynamite bounces off the ground, axis by axis.
    const blockedX = solid(world.terrain, px(nx), px(p.y));
    const blockedY = solid(world.terrain, px(p.x), px(ny));
    const bounce = p.kind === 'dynamite' ? 4 : 2;
    if (blockedX || !blockedY) p.vx = -div(p.vx, bounce);
    if (blockedY || !blockedX) {
      p.vy = -div(p.vy * 2, bounce * 2 + 1);
      p.vx = div(p.vx * 4, 5);
      if (abs(p.vy) < 80) p.vy = 0;
    }
    break;
  }

  if (p.fuse > 0) {
    p.fuse -= 1;
    if (p.fuse === 0) {
      explode(world, p.x, p.y, BLASTS[p.kind]);
      return false;
    }
  }
  if (px(p.y) > WATER_Y) {
    emit(world, { k: 'splash', x: px(p.x) });
    return false;
  }
  const x = px(p.x);
  if (x < -300 || x > world.terrain.w + 300 || p.age > PROJECTILE_MAX_AGE) return false;
  return true;
}

function hitsSnail(world: World, p: Projectile, x: number, y: number): boolean {
  const reach = (SNAIL_R + 2) * FP;
  return world.snails.some((s, index) => {
    if (!s.alive || (index === p.owner && p.age <= OWN_SHOT_GRACE)) return false;
    const dx = s.x - x;
    const dy = s.y - y;
    return dx * dx + dy * dy < reach * reach;
  });
}

/** A crater, damage that falls off with distance, and a push away from the middle. */
export function explode(world: World, x: number, y: number, blast: Blast) {
  carve(world.terrain, px(x), px(y), blast.r);
  emit(world, { k: 'boom', x: px(x), y: px(y), r: blast.r });

  const reach = (blast.r + SNAIL_R) * FP;
  world.snails.forEach((s, index) => {
    if (!s.alive) return;
    const dx = s.x - x;
    const dy = s.y - y;
    const d = isqrt(dx * dx + dy * dy);
    if (d >= reach) return;
    const near = reach - d;
    hurt(world, index, Math.max(1, div(blast.dmg * near, reach)));
    const push = div(blast.knock * near, reach);
    if (d > 0) {
      s.vx += div(dx * push, d);
      s.vy += div(dy * push, d) - div(push, 3);
    } else s.vy -= push;
    s.grounded = false;
    s.walk = 0;
  });
}
