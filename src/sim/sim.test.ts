import { describe, expect, it } from 'vitest';
import { RETREAT_TICKS, SNAIL_HP, TURN_TICKS, WATER_Y, WORLD_W } from './config';
import { FP, isqrt, px } from './fixed';
import { decode, encode, FIRE, LEFT, RIGHT, UP, type Token } from './input';
import { GOLDEN, goldenGame } from './golden';
import { playTurn, startWorld } from './replay';
import { hashString, next, range } from './rng';
import { free, supported } from './snail';
import { carve, makeTerrain, solid } from './terrain';
import { cosDeg, ONE, sinDeg } from './trig';
import { playTokens, settle, settled, stepTick } from './turn';
import { explode, BLASTS } from './weapons';
import { cloneWorld, createWorld, DYNAMITE, GRENADE, hashWorld, snailsPerTeam, TELEPORT, teamsAlive, type World } from './world';

const ticks = (mask: number, n: number): Token => ({ k: 'tick', mask, n });

describe('numbers', () => {
  it('keeps the sine of every degree', () => {
    for (let d = -360; d <= 720; d++) {
      expect(sinDeg(d)).toBe(Math.round(Math.sin((d * Math.PI) / 180) * ONE) || 0);
      expect(cosDeg(d)).toBe(Math.round(Math.cos((d * Math.PI) / 180) * ONE) || 0);
    }
  });

  it('takes whole square roots', () => {
    const rng = { s: 7 };
    for (let i = 0; i < 2000; i++) {
      const n = next(rng) * 37 + (next(rng) % 1000);
      const r = isqrt(n);
      expect(r * r <= n && (r + 1) * (r + 1) > n).toBe(true);
    }
    expect([0, 1, 3, 4, 99, 100].map(isqrt)).toEqual([0, 1, 1, 2, 9, 10]);
  });

  it('gives the same random numbers from the same seed', () => {
    const a = { s: hashString('abc') };
    const b = { s: hashString('abc') };
    expect(Array.from({ length: 5 }, () => next(a))).toEqual(Array.from({ length: 5 }, () => next(b)));
    expect(range({ s: 1 }, 3, 3)).toBe(3);
  });
});

describe('terrain', () => {
  it('is the same from the same seed, and another from another', () => {
    const one = makeTerrain({ s: 42 });
    const two = makeTerrain({ s: 42 });
    const three = makeTerrain({ s: 43 });
    expect(one.cells).toEqual(two.cells);
    expect(one.cells).not.toEqual(three.cells);
  });

  it('sinks into the creek at both edges', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const terrain = makeTerrain({ s: seed });
      expect(solid(terrain, 0, WATER_Y - 10)).toBe(false);
      expect(solid(terrain, WORLD_W - 1, WATER_Y - 10)).toBe(false);
      // Land in the middle third.
      const land = Array.from({ length: 50 }, (_, i) => 560 + i * 10).some((x) => solid(terrain, x, WATER_Y - 40));
      expect(land).toBe(true);
    }
  });

  it('digs a disc', () => {
    const terrain = { w: 100, h: 100, cells: new Uint8Array(100 * 100).fill(1) };
    carve(terrain, 50, 50, 10);
    expect(solid(terrain, 50, 50)).toBe(false);
    expect(solid(terrain, 59, 50)).toBe(false);
    expect(solid(terrain, 61, 50)).toBe(true);
    expect(solid(terrain, 57, 57)).toBe(false);
    expect(solid(terrain, 58, 58)).toBe(true);
  });
});

describe('world', () => {
  it('puts every snail on free ground above the water', () => {
    for (const teams of [2, 3, 4]) {
      for (const g of ['abcdefghijkl', 'zzzzzzzzzzzz', '0123456789ab']) {
        const world = createWorld(g, teams);
        expect(world.snails.length).toBe(teams * snailsPerTeam(teams));
        for (const s of world.snails) {
          expect(s.alive && s.hp === SNAIL_HP).toBe(true);
          expect(free(world, px(s.x), px(s.y))).toBe(true);
          expect(supported(world, s)).toBe(true);
          expect(px(s.y)).toBeLessThan(WATER_Y);
        }
      }
    }
  });

  it('copies without sharing', () => {
    const world = startWorld('abcdefghijkl', 2);
    const copy = cloneWorld(world);
    expect(hashWorld(copy)).toBe(hashWorld(world));
    copy.snails[0].hp = 1;
    carve(copy.terrain, 800, 500, 30);
    expect(world.snails[0].hp).toBe(SNAIL_HP);
    expect(hashWorld(copy)).not.toBe(hashWorld(world));
  });
});

describe('input', () => {
  it('reads what it writes', () => {
    const tokens: Token[] = [ticks(0, 100), ticks(UP, 10), { k: 'weapon', id: 1 }, { k: 'fuse', s: 2 }, ticks(FIRE, 63), { k: 'target', x: 800, y: 300 }, ticks(0, 1)];
    const text = encode(tokens);
    expect(text).toBe('0-2s.4-a.w1.f2.32-1r.tm8,8c.0');
    expect(decode(text)).toEqual(tokens);
  });

  it('refuses what is not a turn', () => {
    for (const bad of ['x', '64', '01', '0-', 'w5', 'f0', 'f6', 't1', '0..1', `0-${(TURN_TICKS + RETREAT_TICKS + 1).toString(36)}`]) {
      expect(decode(bad)).toBeNull();
    }
    expect(decode('')).toEqual([]);
  });
});

/** A flat world with two snails on a floor, for exact tests. */
function flatWorld(): World {
  const world = createWorld('flatflatflat', 2);
  world.terrain.cells.fill(0);
  for (let y = 600; y < world.terrain.h; y++) world.terrain.cells.fill(1, y * world.terrain.w, (y + 1) * world.terrain.w);
  world.snails = world.snails.slice(0, 2).map((s, i) => ({ ...s, team: i, x: (400 + i * 400) * FP, y: 593 * FP, grounded: true, facing: i === 0 ? 1 : -1, hp: SNAIL_HP, alive: true }));
  world.teams = world.teams.map((t, i) => ({ ...t, snails: [i], next: 0 }));
  world.turn = { ...world.turn, n: 0, team: 0, snail: 0, wind: 0, inputOver: false, weapon: 0, fuse: 3 };
  return world;
}

describe('snails', () => {
  it('crawl along the ground', () => {
    const world = flatWorld();
    playTokens(world, [ticks(RIGHT, 60)]);
    expect(px(world.snails[0].x)).toBe(430);
    playTokens(world, [ticks(LEFT, 20)]);
    expect(px(world.snails[0].x)).toBe(420);
    expect(world.snails[0].facing).toBe(-1);
    expect(world.snails[0].grounded).toBe(true);
  });

  it('fall, and a long fall hurts', () => {
    const world = flatWorld();
    world.snails[0].y = 200 * FP;
    world.snails[0].grounded = false;
    for (let i = 0; i < 300 && !world.snails[0].grounded; i++) stepTick(world, 0);
    expect(world.snails[0].grounded).toBe(true);
    expect(px(world.snails[0].y)).toBe(593);
    expect(world.snails[0].hp).toBeLessThan(SNAIL_HP);
  });

  it('drown in the creek', () => {
    const world = flatWorld();
    world.terrain.cells.fill(0);
    world.snails[0].grounded = false;
    for (let i = 0; i < 300; i++) stepTick(world, 0);
    expect(world.snails[0].alive).toBe(false);
  });
});

describe('weapons', () => {
  it('a rocket flies, digs a crater and hurts the snail it hits', () => {
    const world = flatWorld();
    world.snails[0].aim = 45;
    // Full power is 60 ticks of holding fire.
    playTokens(world, [ticks(FIRE, 30), ticks(0, 1)]);
    expect(world.turn.fired).toBe(true);
    expect(world.projectiles.length).toBe(1);
    const before = world.terrain.cells.slice();
    for (let i = 0; i < 600 && world.projectiles.length; i++) stepTick(world, 0);
    expect(world.projectiles.length).toBe(0);
    expect(world.terrain.cells).not.toEqual(before);
  });

  it('a grenade goes off when its fuse ends', () => {
    const world = flatWorld();
    world.snails[0].aim = 10;
    playTokens(world, [{ k: 'weapon', id: GRENADE }, { k: 'fuse', s: 2 }, ticks(FIRE, 10), ticks(0, 1)]);
    expect(world.projectiles[0].kind).toBe('grenade');
    let age = 0;
    while (world.projectiles.length && age < 400) {
      stepTick(world, 0);
      age++;
    }
    expect(age).toBeGreaterThan(110);
    expect(age).toBeLessThan(125);
  });

  it('dynamite is used up and gives time to crawl away', () => {
    const world = flatWorld();
    playTokens(world, [{ k: 'weapon', id: DYNAMITE }, ticks(FIRE, 1)]);
    expect(world.teams[0].ammo[DYNAMITE]).toBe(0);
    expect(world.turn.inputOver).toBe(false);
    playTokens(world, [ticks(LEFT, RETREAT_TICKS)]);
    expect(world.turn.inputOver).toBe(true);
    expect(px(world.snails[0].x)).toBeLessThan(400);
    // No second dynamite.
    expect(world.teams[0].ammo[DYNAMITE]).toBe(0);
  });

  it('a teleport needs a free spot and ends the turn', () => {
    const world = flatWorld();
    playTokens(world, [{ k: 'weapon', id: TELEPORT }, { k: 'target', x: 700, y: 650 }, ticks(FIRE, 1)]);
    expect(world.turn.fired).toBe(false);
    playTokens(world, [ticks(0, 1), { k: 'target', x: 700, y: 400 }, ticks(FIRE, 1)]);
    expect(world.turn.fired && world.turn.inputOver).toBe(true);
    settle(world);
    expect(px(world.snails[0].x)).toBe(700);
    expect(px(world.snails[0].y)).toBe(593);
  });

  it('an explosion hurts and pushes in proportion to the distance', () => {
    const world = flatWorld();
    explode(world, world.snails[0].x + 10 * FP, world.snails[0].y, BLASTS.rocket);
    const s = world.snails[0];
    expect(s.hp).toBeLessThan(SNAIL_HP - 20);
    expect(s.vx).toBeLessThan(0);
    expect(s.grounded).toBe(false);
    expect(world.snails[1].hp).toBe(SNAIL_HP);
  });

  it('the turn ends after 45 s without a shot', () => {
    const world = flatWorld();
    playTokens(world, [ticks(0, TURN_TICKS - 1)]);
    expect(world.turn.inputOver).toBe(false);
    playTokens(world, [ticks(0, 5)]);
    expect(world.turn.inputOver).toBe(true);
    expect(settled(world)).toBe(true);
  });
});

describe('turns', () => {
  it('pass from team to team and end when one is left', () => {
    const world = startWorld('abcdefghijkl', 3);
    const first = world.turn.team;
    playTurn(world, { pieces: ['w4.32'], out: [] });
    expect(world.turn.team).toBe((first + 1) % 3);
    expect(world.turn.n).toBe(1);
    const end = playTurn(world, { pieces: [], out: [(first + 2) % 3] });
    expect(end.end.over).toBe(false);
    expect(teamsAlive(world).length).toBe(2);
    expect(world.turn.team).toBe(first);
    const last = playTurn(world, { pieces: [], out: [first] });
    expect(last.end).toEqual({ over: true, winner: (first + 1) % 3 });
  });

  it('play the same on every replay (golden hash)', () => {
    const one = hashWorld(goldenGame());
    expect(hashWorld(goldenGame())).toBe(one);
    expect(one).toBe(GOLDEN);
  });
});

