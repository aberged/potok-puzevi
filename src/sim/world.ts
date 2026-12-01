// The world of one game at one moment: the ground, the snails, what flies,
// the teams and the turn in play. It is plain data, so it can be copied and
// hashed, and only the functions of src/sim change it.

import { AIM_START, FUSE_START, SNAIL_HP, SNAIL_R, WATER_Y, WORLD_H, WORLD_W } from './config';
import { FP } from './fixed';
import { hashString, range, type Rng } from './rng';
import { free } from './snail';
import { groundBelow, makeTerrain, type Terrain } from './terrain';

export const WEAPONS = ['rocket', 'grenade', 'dynamite', 'teleport', 'skip'] as const;
export type WeaponKind = (typeof WEAPONS)[number];
export const ROCKET = 0;
export const GRENADE = 1;
export const DYNAMITE = 2;
export const TELEPORT = 3;
export const SKIP = 4;
/** Shots of each weapon a team starts with; -1 for as many as it likes. */
export const START_AMMO = [-1, -1, 1, 1, -1];

export type Snail = {
  team: number;
  /** The middle of the snail, in units. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
  facing: 1 | -1;
  grounded: boolean;
  /** Ticks toward the next crawled pixel. */
  walk: number;
  /** Degrees above the horizon, toward `facing`. */
  aim: number;
};

export type ProjectileKind = 'rocket' | 'grenade' | 'dynamite';

export type Projectile = {
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Ticks to the explosion; -1 for one that goes off when it hits. */
  fuse: number;
  age: number;
  /** The snail that fired it. */
  owner: number;
};

export type Team = {
  /** Indexes into `snails`. */
  snails: number[];
  /** Where in `snails` the team's next turn starts looking. */
  next: number;
  ammo: number[];
  /** The player left or was dropped; the team's snails are gone. */
  out: boolean;
};

export type TurnState = {
  n: number;
  team: number;
  snail: number;
  /** Units per tick added to a rocket's horizontal speed. */
  wind: number;
  weapon: number;
  /** Seconds on a grenade's fuse. */
  fuse: number;
  charge: number;
  charging: boolean;
  fired: boolean;
  /** Ticks of input so far, before and after firing. */
  inputTicks: number;
  sinceFire: number;
  inputOver: boolean;
  /** The teleport target, in pixels. */
  target: [number, number] | null;
  prevMask: number;
};

/** What happened, for drawing; never part of the game's state. */
export type SimEvent =
  | { k: 'boom'; x: number; y: number; r: number }
  | { k: 'hurt'; snail: number; dmg: number }
  | { k: 'splash'; x: number }
  | { k: 'die'; snail: number }
  | { k: 'shot'; weapon: number }
  | { k: 'teleport'; snail: number };

export type World = {
  terrain: Terrain;
  rng: Rng;
  tick: number;
  snails: Snail[];
  projectiles: Projectile[];
  teams: Team[];
  turn: TurnState;
  /** Set by whoever draws the world; null in the fold. */
  events: SimEvent[] | null;
};

export function snailsPerTeam(teams: number): number {
  return teams <= 2 ? 4 : teams === 3 ? 3 : 2;
}

export function emptyTurn(): TurnState {
  return {
    n: -1,
    team: -1,
    snail: -1,
    wind: 0,
    weapon: 0,
    fuse: FUSE_START,
    charge: 0,
    charging: false,
    fired: false,
    inputTicks: 0,
    sinceFire: 0,
    inputOver: true,
    target: null,
    prevMask: 0,
  };
}

/** A new world for a game: the ground and the snails from the game id, before the first turn. */
export function createWorld(g: string, teamCount: number): World {
  const rng: Rng = { s: hashString(`puzevi1|${g}|${teamCount}`) };
  const terrain = makeTerrain(rng, WORLD_W, WORLD_H);
  const world: World = { terrain, rng, tick: 0, snails: [], projectiles: [], teams: [], turn: emptyTurn(), events: null };

  const perTeam = snailsPerTeam(teamCount);
  for (let t = 0; t < teamCount; t++) world.teams.push({ snails: [], next: 0, ammo: [...START_AMMO], out: false });

  // Round by round, so no team gets all the good spots.
  for (let i = 0; i < perTeam; i++) {
    for (let t = 0; t < teamCount; t++) {
      const [x, y] = spawnPoint(world);
      world.teams[t].snails.push(world.snails.length);
      world.snails.push({
        team: t,
        x: x * FP,
        y: y * FP,
        vx: 0,
        vy: 0,
        hp: SNAIL_HP,
        alive: true,
        facing: x < WORLD_W / 2 ? 1 : -1,
        grounded: true,
        walk: 0,
        aim: AIM_START,
      });
    }
  }
  return world;
}

/** A free spot on the ground, above the water and away from the other snails. */
function spawnPoint(world: World): [number, number] {
  const { terrain } = world;
  for (let attempt = 0; attempt < 400; attempt++) {
    const spacing = attempt < 200 ? 70 : attempt < 300 ? 40 : 0;
    const x = range(world.rng, 60, terrain.w - 60);
    const top = groundBelow(terrain, x, 0);
    if (top < 0 || top > WATER_Y - 30) continue;
    let y = top - SNAIL_R - 1;
    let lift = 0;
    while (!free(world, x, y) && lift < 20) {
      y--;
      lift++;
    }
    if (!free(world, x, y)) continue;
    const near = world.snails.some((s) => Math.abs(s.x / FP - x) < spacing && Math.abs(s.y / FP - y) < 80);
    if (near) continue;
    // Settle onto the ground under the spot.
    while (free(world, x, y + 1) && y < WATER_Y) y++;
    if (y >= WATER_Y - SNAIL_R) continue;
    return [x, y];
  }
  return [world.terrain.w >> 1, 100];
}

export function cloneWorld(world: World): World {
  return {
    terrain: { w: world.terrain.w, h: world.terrain.h, cells: world.terrain.cells.slice() },
    rng: { s: world.rng.s },
    tick: world.tick,
    snails: world.snails.map((s) => ({ ...s })),
    projectiles: world.projectiles.map((p) => ({ ...p })),
    teams: world.teams.map((t) => ({ ...t, snails: [...t.snails], ammo: [...t.ammo] })),
    turn: { ...world.turn, target: world.turn.target ? [world.turn.target[0], world.turn.target[1]] : null },
    events: null,
  };
}

/** A hash of everything that decides the game, to compare two worlds. */
export function hashWorld(world: World): string {
  let h = 0x811c9dc5;
  const mix = (n: number) => {
    // Numbers can pass 32 bits: mix the low and the high part.
    const low = n % 0x100000000;
    const high = Math.floor(n / 0x100000000);
    h = Math.imul(h ^ (low >>> 0), 0x01000193) >>> 0;
    h = Math.imul(h ^ (high >>> 0), 0x01000193) >>> 0;
  };
  const cells = world.terrain.cells;
  for (let i = 0; i < cells.length; i++) h = Math.imul(h ^ cells[i], 0x01000193) >>> 0;
  mix(world.rng.s);
  mix(world.tick);
  for (const s of world.snails) [s.team, s.x, s.y, s.vx, s.vy, s.hp, +s.alive, s.facing, +s.grounded, s.walk, s.aim].forEach(mix);
  for (const p of world.projectiles) [WEAPONS.indexOf(p.kind as WeaponKind), p.x, p.y, p.vx, p.vy, p.fuse, p.age, p.owner].forEach(mix);
  for (const t of world.teams) [t.next, +t.out, ...t.snails, ...t.ammo].forEach(mix);
  const turn = world.turn;
  [turn.n, turn.team, turn.snail, turn.wind, turn.weapon, turn.fuse, turn.charge, +turn.charging, +turn.fired].forEach(mix);
  [turn.inputTicks, turn.sinceFire, +turn.inputOver, turn.target?.[0] ?? -1, turn.target?.[1] ?? -1, turn.prevMask].forEach(mix);
  return h.toString(16).padStart(8, '0');
}

/** The teams still in the game: not out, with a snail alive. */
export function teamsAlive(world: World): number[] {
  const alive: number[] = [];
  world.teams.forEach((team, index) => {
    if (!team.out && team.snails.some((i) => world.snails[i].alive)) alive.push(index);
  });
  return alive;
}

export function teamHp(world: World, team: number): number {
  return world.teams[team].snails.reduce((sum, i) => sum + (world.snails[i].alive ? world.snails[i].hp : 0), 0);
}

export function emit(world: World, event: SimEvent) {
  world.events?.push(event);
}
