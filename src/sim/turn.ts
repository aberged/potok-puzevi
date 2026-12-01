// A turn, tick by tick. The active snail takes the player's buttons until it
// fires and has crawled away for RETREAT_TICKS, or until TURN_TICKS pass
// without a shot. Then everything settles (at most SETTLE_CAP_TICKS), the
// fallen are taken away, and the next team's next snail is up.
//
// The same functions play a turn live on the player's device, replay it on
// everyone else's, and fold it into the game, so all of them see one world.

import { AIM_MAX, AIM_MIN, CHARGE_TICKS, FUSE_START, RETREAT_TICKS, SETTLE_CAP_TICKS, TURN_TICKS, WIND_MAX } from './config';
import { DOWN, FIRE, JUMP, LEFT, RIGHT, UP, type Token } from './input';
import { range } from './rng';
import { crawl, jump, stepSnail } from './snail';
import { charges, endsTurnAtOnce, fire, hasAmmo, stepProjectiles } from './weapons';
import { emit, teamsAlive, WEAPONS, type World } from './world';

/** Starts turn n for a team: its next living snail, and a new wind. */
export function beginTurn(world: World, team: number) {
  const t = world.teams[team];
  let snail = -1;
  for (let k = 0; k < t.snails.length; k++) {
    const at = (t.next + k) % t.snails.length;
    if (world.snails[t.snails[at]].alive) {
      snail = t.snails[at];
      t.next = (at + 1) % t.snails.length;
      break;
    }
  }
  world.turn = {
    n: world.turn.n + 1,
    team,
    snail,
    wind: range(world.rng, -WIND_MAX, WIND_MAX),
    weapon: 0,
    fuse: FUSE_START,
    charge: 0,
    charging: false,
    fired: false,
    inputTicks: 0,
    sinceFire: 0,
    inputOver: snail < 0,
    target: null,
    prevMask: 0,
  };
}

/** The first team to play: chosen by the seed. */
export function firstTeam(world: World): number {
  return range(world.rng, 0, world.teams.length - 1);
}

/** A choice between ticks: weapon, fuse, teleport target. */
export function applyChoice(world: World, token: Exclude<Token, { k: 'tick' }>) {
  const turn = world.turn;
  if (turn.inputOver || turn.fired || turn.charging) return;
  if (token.k === 'weapon') {
    if (token.id >= 0 && token.id < WEAPONS.length && hasAmmo(world, turn.team, token.id)) turn.weapon = token.id;
  } else if (token.k === 'fuse') turn.fuse = token.s;
  else turn.target = [token.x, token.y];
}

/** One tick: the active snail takes `mask` (while its input lasts), then everything moves. */
export function stepTick(world: World, mask: number) {
  const turn = world.turn;
  if (!turn.inputOver) {
    applyMask(world, mask);
    turn.inputTicks += 1;
    if (turn.fired) turn.sinceFire += 1;
    const snail = world.snails[turn.snail];
    if (!snail?.alive) turn.inputOver = true;
    else if (turn.fired && (endsTurnAtOnce(turn.weapon) || turn.sinceFire >= RETREAT_TICKS)) turn.inputOver = true;
    else if (!turn.fired && turn.inputTicks >= TURN_TICKS) turn.inputOver = true;
  }

  stepProjectiles(world);
  for (let i = 0; i < world.snails.length; i++) stepSnail(world, i);
  world.tick += 1;
}

function applyMask(world: World, mask: number) {
  const turn = world.turn;
  const s = world.snails[turn.snail];
  if (!s?.alive) return;
  const pressed = mask & ~turn.prevMask;
  turn.prevMask = mask;

  if (!turn.fired) {
    if (mask & UP) s.aim = Math.min(AIM_MAX, s.aim + 1);
    if (mask & DOWN) s.aim = Math.max(AIM_MIN, s.aim - 1);

    if (charges(turn.weapon)) {
      if (turn.charging) {
        if (mask & FIRE) {
          turn.charge += 1;
          if (turn.charge >= CHARGE_TICKS) fire(world);
        } else fire(world);
      } else if (pressed & FIRE && hasAmmo(world, turn.team, turn.weapon)) {
        turn.charging = true;
        turn.charge = 1;
      }
    } else if (pressed & FIRE) fire(world);
  }

  if (turn.charging || !s.grounded) return;
  const left = (mask & LEFT) !== 0;
  const right = (mask & RIGHT) !== 0;
  if (left !== right) crawl(world, s, left ? -1 : 1);
  else s.walk = 0;
  if (pressed & JUMP) jump(s);
}

/** Plays tokens while the turn takes input; whatever comes after is ignored. */
export function playTokens(world: World, tokens: Token[]) {
  for (const token of tokens) {
    if (world.turn.inputOver) return;
    if (token.k !== 'tick') {
      applyChoice(world, token);
      continue;
    }
    for (let i = 0; i < token.n && !world.turn.inputOver; i++) stepTick(world, token.mask);
  }
}

/** Nothing flies and every snail stands on the ground. */
export function settled(world: World): boolean {
  return world.projectiles.length === 0 && world.snails.every((s) => !s.alive || s.grounded);
}

/** Ends the input of the turn: from here on, nothing takes buttons. */
export function endInput(world: World) {
  world.turn.inputOver = true;
  world.turn.charging = false;
}

/** One tick of settling, after `ticks` of them; false once there is nothing left to settle. */
export function settleStep(world: World, ticks: number): boolean {
  if (settled(world) || ticks >= SETTLE_CAP_TICKS) return false;
  stepTick(world, 0);
  return true;
}

/** The input is over: lets everything settle. Returns how many ticks that took. */
export function settle(world: World): number {
  endInput(world);
  let ticks = 0;
  while (settleStep(world, ticks)) ticks += 1;
  return ticks;
}

export type TurnEnd = { over: boolean; winner: number | null };

/**
 * Ends the turn: snails without health die, teams in `out` leave, and the
 * next team starts its turn, unless at most one team is left.
 */
export function closeTurn(world: World, out: number[]): TurnEnd {
  world.snails.forEach((s, index) => {
    if (s.alive && s.hp <= 0) {
      s.alive = false;
      emit(world, { k: 'die', snail: index });
    }
  });
  for (const team of out) {
    const t = world.teams[team];
    if (!t || t.out) continue;
    t.out = true;
    for (const index of t.snails) {
      if (world.snails[index].alive) {
        world.snails[index].alive = false;
        emit(world, { k: 'die', snail: index });
      }
    }
  }

  const alive = teamsAlive(world);
  if (alive.length <= 1) {
    world.turn = { ...world.turn, inputOver: true, charging: false };
    return { over: true, winner: alive[0] ?? null };
  }
  const count = world.teams.length;
  for (let k = 1; k <= count; k++) {
    const team = (world.turn.team + k) % count;
    if (alive.includes(team)) {
      beginTurn(world, team);
      break;
    }
  }
  return { over: false, winner: null };
}
