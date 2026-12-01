// One game, computed from its values. Values only ever get added and anyone
// may write anything, so the state is a fold over all of a game's values in
// the order Potok gave them ids: the first value that fits wins its place,
// and everything else is ignored (and kept in `rejected` to explain why).
// Every client folds the same values the same way, so every client sees the
// same game, whatever order the values reached it in.
//
// The table (open, join, leave, cancel, start) seats 2 to 4 players. In play,
// the player whose team is up sends the turn's input in pieces (`in`); the
// piece with `end` closes the turn, and the simulation plays it out. A turn
// nobody closes in time may be skipped by another player, by Potok's clock.
// Leaving (`resign`, or two skipped turns in a row) takes effect when the
// turn in play ends, so a turn always replays as its player saw it.
//
// Playing turns out is the costly part, so the fold keeps what it learned in
// a SimCache: per world (named by the hash of every record before it) who is
// up next, and copies of the last few worlds to go on from.

import { RETREAT_TICKS, TICKS_PER_SECOND, TURN_TICKS } from '../sim/config';
import { decode } from '../sim/input';
import { nextSig, playTurn, startSig, startWorld, type TurnRecord } from '../sim/replay';
import { cloneWorld, teamHp, teamsAlive, type World } from '../sim/world';
import type { Entry, Msg, RulesVersion, SkipMsg } from './protocol';

/** Wall time of a whole turn: 45 s to act and 3 s to crawl away. */
export const TURN_MS = ((TURN_TICKS + RETREAT_TICKS) * 1000) / TICKS_PER_SECOND;
/** Slack on top, for slow networks and slow devices. */
export const GRACE_MS = 30_000;
/** Before the first turn: time to load the game and look at the map. */
export const FIRST_TURN_EXTRA_MS = 15_000;
/** A team whose turns are skipped this many times in a row is dropped. */
export const OUT_AFTER_SKIPS = 2;
/**
 * Rules 2: a player in a turn sends a piece every 3 s, so one who sent none
 * for this long has gone (closed the app, lost the connection) and may be
 * skipped before the turn's time is up.
 */
export const IDLE_MS = 20_000;

export type Phase = 'open' | 'playing' | 'over' | 'cancelled';

export type Player = { id: number; name: string | null };

export type TeamInfo = { alive: boolean; out: boolean; hp: number; snails: number };

export type ResultReason = 'win' | 'draw' | 'left';

/** `winner` is a team (a seat), or null for a draw. */
export type Result = { winner: number | null; reason: ResultReason };

export type TurnEndCause = 'end' | 'skip' | 'resign';

/** A turn that is over. */
export type DoneTurn = {
  n: number;
  team: number;
  /** The world it started from, and the one it led to. */
  sig: string;
  endSig: string;
  record: TurnRecord;
  cause: TurnEndCause;
  settleTicks: number;
  endId: number;
};

/** The turn in play. */
export type Turn = {
  n: number;
  team: number;
  /** The world it starts from. */
  sig: string;
  /** The value that started it, and when (null until Potok's time is known). */
  startId: number;
  startAt: number | null;
  /** How long the world settled before the turn could begin. */
  waitMs: number;
  /** The pieces in order, as far as there is no gap. */
  pieces: string[];
  /** The last piece its player sent (any `k`), and when; null before the first. */
  activity: { id: number; at: number | null } | null;
};

export type Game = {
  g: string;
  openId: number;
  openedAt: number | null;
  seats: number;
  rules: RulesVersion;
  /** In the order they sat down; once the game starts, player i plays team i. */
  players: Player[];
  phase: Phase;
  turn: Turn | null;
  done: DoneTurn[];
  /** The world at the start of the game. */
  startSig: string | null;
  /** The world now: at the start of the turn in play, or at the end. */
  sig: string | null;
  teams: TeamInfo[];
  /** Turns skipped in a row, per team. */
  skips: number[];
  result: Result | null;
  /** The id and time of the last value that changed the game. */
  lastId: number;
  lastAt: number | null;
  /** A skip came without a time: the game must be read again from the list. */
  needsTimes: boolean;
  rejected: { id: number; why: string }[];
};

// --- The simulation cache ---

/** What the fold needs to know of a world: who is up, and how the teams stand. */
export type WorldMeta = {
  n: number;
  team: number;
  over: boolean;
  winner: number | null;
  teams: TeamInfo[];
  /** The settling that led to this world, in ticks. */
  settleTicks: number;
};

export type SimCache = { metas: Map<string, WorldMeta>; worlds: Map<string, World> };

/** How many worlds a cache keeps to go on from. */
const KEPT_WORLDS = 3;

export function newSimCache(): SimCache {
  return { metas: new Map(), worlds: new Map() };
}

function keepWorld(cache: SimCache, sig: string, world: World) {
  cache.worlds.delete(sig);
  cache.worlds.set(sig, cloneWorld(world));
  while (cache.worlds.size > KEPT_WORLDS) cache.worlds.delete(cache.worlds.keys().next().value as string);
}

function metaOf(world: World, settleTicks: number, over: boolean, winner: number | null): WorldMeta {
  const alive = teamsAlive(world);
  return {
    n: world.turn.n,
    team: world.turn.team,
    over,
    winner,
    settleTicks,
    teams: world.teams.map((team, index) => ({
      alive: alive.includes(index),
      out: team.out,
      hp: teamHp(world, index),
      snails: team.snails.filter((i) => world.snails[i].alive).length,
    })),
  };
}

/**
 * The world named `sig` in a game: from the cache, or played again from the
 * nearest kept world before it. Always a fresh copy.
 */
export function worldAt(game: Pick<Game, 'g' | 'players' | 'startSig' | 'done'>, sig: string, cache: SimCache): World | null {
  const kept = cache.worlds.get(sig);
  if (kept) return cloneWorld(kept);
  if (game.startSig === null) return null;

  // The turns up to the one that ends in `sig`.
  const sigs = [game.startSig, ...game.done.map((turn) => turn.endSig)];
  const target = sigs.lastIndexOf(sig);
  if (target < 0) return null;
  let from = target;
  while (from > 0 && !cache.worlds.has(sigs[from])) from--;
  const world = from === 0 && !cache.worlds.has(sigs[0]) ? startWorld(game.g, game.players.length) : cloneWorld(cache.worlds.get(sigs[from])!);
  for (let i = from; i < target; i++) playTurn(world, game.done[i].record);
  keepWorld(cache, sig, world);
  return world;
}

// --- The fold ---

/** The seat of a profile in a game, or null for someone who does not play. */
export function seatOf(game: Pick<Game, 'players'>, id: number | null | undefined): number | null {
  if (id === null || id === undefined) return null;
  const seat = game.players.findIndex((player) => player.id === id);
  return seat < 0 ? null : seat;
}

/** Sorts by id and keeps one entry per id. */
export function ordered(entries: Iterable<Entry>): Entry[] {
  const byId = new Map<number, Entry>();
  for (const entry of entries) {
    const known = byId.get(entry.id);
    // A listed copy carries the time that a live one lacks.
    if (!known || (known.at === null && entry.at !== null)) byId.set(entry.id, entry);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** When the turn's time is up, by Potok's clock; null while unknown. */
export function turnDeadline(turn: Turn): number | null {
  return turn.startAt === null ? null : turn.startAt + turn.waitMs + TURN_MS + GRACE_MS;
}

/** Rules 2: when the turn's player has been quiet too long, by Potok's clock; null while unknown. */
export function idleDeadline(turn: Turn): number | null {
  if (turn.activity) return turn.activity.at === null ? null : turn.activity.at + IDLE_MS;
  return turn.startAt === null ? null : turn.startAt + turn.waitMs + IDLE_MS;
}

/** The first moment a skip of the turn may be valid, as far as the times are known. */
export function skipDeadline(game: Pick<Game, 'rules'>, turn: Turn): number | null {
  const known = [turnDeadline(turn), game.rules >= 2 ? idleDeadline(turn) : null].filter((t): t is number => t !== null);
  return known.length > 0 ? Math.min(...known) : null;
}

/** The game the entries of one `g` make, or null while its `open` is unknown. */
export function foldGame(entries: Iterable<Entry>, cache: SimCache = newSimCache()): Game | null {
  const list = ordered(entries);
  const openIndex = list.findIndex((entry) => entry.msg.t === 'open' && entry.msg.p === entry.by);
  if (openIndex < 0) return null;

  const openEntry = list[openIndex];
  const open = openEntry.msg as Extract<Msg, { t: 'open' }>;
  const game: Game = {
    g: open.g,
    openId: openEntry.id,
    openedAt: openEntry.at,
    seats: open.seats,
    rules: open.r,
    players: [{ id: openEntry.by, name: openEntry.name }],
    phase: 'open',
    turn: null,
    done: [],
    startSig: null,
    sig: null,
    teams: [],
    skips: [],
    result: null,
    lastId: openEntry.id,
    lastAt: openEntry.at,
    needsTimes: false,
    rejected: [],
  };

  const reject = (entry: Entry, why: string) => game.rejected.push({ id: entry.id, why });
  list.slice(0, openIndex).forEach((entry) => reject(entry, 'before open'));

  const changed = (entry: Entry) => {
    game.lastId = entry.id;
    game.lastAt = entry.at;
  };

  /** Pieces of the turn in play that came after a gap, by `k`. */
  let waiting = new Map<number, { d: string; end: boolean; id: number }>();
  /** Teams that leave when the turn in play ends. */
  const leaving = new Set<number>();
  /** The world the fold plays on from turn to turn, so it is not copied at every turn. */
  let working: { sig: string; world: World } | null = null;

  const beginTurn = (meta: WorldMeta, sig: string, entry: Entry, waitMs: number) => {
    game.sig = sig;
    game.teams = meta.teams;
    if (meta.over) {
      game.phase = 'over';
      game.turn = null;
      const left = game.done.at(-1)?.record.out.length ?? 0;
      game.result = { winner: meta.winner, reason: meta.winner === null ? 'draw' : left > 0 ? 'left' : 'win' };
      return;
    }
    game.turn = { n: meta.n, team: meta.team, sig, startId: entry.id, startAt: entry.at, waitMs, pieces: [], activity: null };
    waiting = new Map();
  };

  const start = (entry: Entry) => {
    const teams = game.players.length;
    const sig = startSig(game.g, teams);
    let meta = cache.metas.get(sig);
    if (!meta) {
      const world = startWorld(game.g, teams);
      meta = metaOf(world, 0, false, null);
      cache.metas.set(sig, meta);
      working = { sig, world };
    }
    game.phase = 'playing';
    game.startSig = sig;
    game.skips = game.players.map(() => 0);
    beginTurn(meta, sig, entry, FIRST_TURN_EXTRA_MS);
    changed(entry);
  };

  const closeTurn = (entry: Entry, cause: TurnEndCause) => {
    const turn = game.turn!;
    if (cause === 'skip') {
      game.skips[turn.team] += 1;
      if (game.skips[turn.team] >= OUT_AFTER_SKIPS) leaving.add(turn.team);
    } else if (cause === 'end') game.skips[turn.team] = 0;

    const record: TurnRecord = { pieces: [...turn.pieces], out: [...leaving].filter((team) => !game.teams[team]?.out).sort() };
    leaving.clear();
    for (const piece of waiting.values()) game.rejected.push({ id: piece.id, why: 'after the end' });

    const sig = nextSig(turn.sig, record);
    let meta = cache.metas.get(sig);
    if (!meta) {
      const world = working?.sig === turn.sig ? working.world : worldAt(game, turn.sig, cache);
      if (!world) throw new Error('missing world');
      const played = playTurn(world, record);
      meta = metaOf(world, played.settleTicks, played.end.over, played.end.winner);
      cache.metas.set(sig, meta);
      working = { sig, world };
    }
    game.done.push({ n: turn.n, team: turn.team, sig: turn.sig, endSig: sig, record, cause, settleTicks: meta.settleTicks, endId: entry.id });
    beginTurn(meta, sig, entry, (meta.settleTicks * 1000) / TICKS_PER_SECOND);
    changed(entry);
  };

  /** Teams still to play once the ones leaving are gone. */
  const staying = () => game.teams.filter((team, index) => team.alive && !leaving.has(index)).length;

  for (const entry of list.slice(openIndex + 1)) {
    const msg = entry.msg;
    const seat = seatOf(game, entry.by);

    if (game.phase === 'cancelled' || game.phase === 'over') {
      reject(entry, game.phase);
      continue;
    }

    if (game.phase === 'open') {
      if (msg.t === 'join') {
        if (seat !== null) reject(entry, 'seated');
        else if (msg.p !== entry.by) reject(entry, 'p');
        else {
          game.players.push({ id: entry.by, name: entry.name });
          if (game.players.length >= game.seats) start(entry);
          else changed(entry);
        }
      } else if (msg.t === 'leave') {
        if (seat === null || seat === 0) reject(entry, 'cannot leave');
        else {
          game.players.splice(seat, 1);
          changed(entry);
        }
      } else if (msg.t === 'cancel') {
        if (seat !== 0) reject(entry, 'not the creator');
        else {
          game.phase = 'cancelled';
          changed(entry);
        }
      } else if (msg.t === 'start') {
        if (seat !== 0) reject(entry, 'not the creator');
        else if (game.players.length < 2) reject(entry, 'alone');
        else start(entry);
      } else reject(entry, 'not started');
      continue;
    }

    // Playing.
    const turn = game.turn!;
    if (seat === null) {
      reject(entry, 'spectator');
      continue;
    }

    if (msg.t === 'resign') {
      if (!game.teams[seat]?.alive || leaving.has(seat)) reject(entry, 'out');
      else {
        leaving.add(seat);
        if (seat === turn.team || staying() <= 1) closeTurn(entry, 'resign');
        else changed(entry);
      }
    } else if (msg.t === 'in') {
      if (seat !== turn.team) reject(entry, 'not your turn');
      else if (msg.n !== turn.n) reject(entry, 'turn');
      else if (msg.k < turn.pieces.length || waiting.has(msg.k)) reject(entry, 'piece twice');
      else if (decode(msg.d) === null) reject(entry, 'input');
      else {
        waiting.set(msg.k, { d: msg.d, end: msg.end, id: entry.id });
        turn.activity = { id: entry.id, at: entry.at };
        let ended = false;
        while (!ended && waiting.has(turn.pieces.length)) {
          const piece = waiting.get(turn.pieces.length)!;
          waiting.delete(turn.pieces.length);
          turn.pieces.push(piece.d);
          ended = piece.end;
        }
        if (ended) closeTurn(entry, 'end');
        else changed(entry);
      }
    } else if (msg.t === 'skip') {
      const why = skipProblem(game, turn, entry as Entry<SkipMsg>, seat, leaving);
      if (why === 'no time') game.needsTimes = true;
      if (why) reject(entry, why);
      else closeTurn(entry, 'skip');
    } else reject(entry, 'playing');
  }

  // The last world played goes into the cache, for the next fold and the game screen.
  // (The closures above set `working`, which TypeScript's flow analysis does not see.)
  const last = working as { sig: string; world: World } | null;
  if (last) keepWorld(cache, last.sig, last.world);
  return game;
}

function skipProblem(game: Game, turn: Turn, entry: Entry<SkipMsg>, seat: number, leaving: Set<number>): string | null {
  if (entry.msg.n !== turn.n) return 'turn';
  if (seat === turn.team) return 'own turn';
  if (!game.teams[seat]?.alive || leaving.has(seat)) return 'out';
  if (entry.at === null) return 'no time';
  const full = turnDeadline(turn);
  if (full !== null && entry.at >= full) return null;
  const idle = game.rules >= 2 ? idleDeadline(turn) : null;
  if (idle !== null && entry.at >= idle) return null;
  // A time it would take to judge is not known yet: the game is read again.
  if (full === null || (game.rules >= 2 && idle === null)) return 'no time';
  return 'too early';
}

/** The team whose player is `id`, while the game is on and the team still plays. */
export function liveSeat(game: Game, id: number | null | undefined): number | null {
  const seat = seatOf(game, id);
  if (seat === null || game.phase !== 'playing') return null;
  return game.teams[seat]?.alive ? seat : null;
}
