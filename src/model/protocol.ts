// The app's values. Every write is a plain data value `{v: 1, t, g, ...}`:
// `t` says what happened and `g` names the game, a random string the client
// makes when it opens a table. Anyone in the group can write anything, so a
// value is read strictly: whatever does not have exactly the right shape is
// not a message at all. Who wrote it comes from Potok (`creator_id`), never
// from the data.

import type { PotokData, PotokListedValue, PotokValue } from '../potok';
import { MAX_DATA, MAX_TICKS } from '../sim/input';

export const MIN_SEATS = 2;
export const MAX_SEATS = 4;
/** No game has more turns than this. */
export const MAX_TURNS = 2_000;
/** A turn is sent in pieces of about 3 s, so 45 s take some 16. */
export const MAX_PIECES = 60;

/**
 * The rules a table is played by. 1: a turn may be skipped once its time is
 * up. 2 (new tables): also once its player has sent no piece for 20 s.
 */
export type RulesVersion = 1 | 2;
export const RULES: RulesVersion = 2;

export type OpenMsg = {
  t: 'open';
  g: string;
  /** How many players the table waits for, 2 to 4. */
  seats: number;
  /** The author's profile id, so `match: {p}` finds a player's games. */
  p: number;
  /** The rules; tables from before it had none, and play by 1. */
  r: RulesVersion;
};
export type JoinMsg = { t: 'join'; g: string; p: number };
export type LeaveMsg = { t: 'leave'; g: string };
export type CancelMsg = { t: 'cancel'; g: string };
export type StartMsg = { t: 'start'; g: string };
/** Piece `k` of turn `n`: the input in `d` (see sim/input.ts); `end` closes the turn. */
export type InMsg = { t: 'in'; g: string; n: number; k: number; d: string; end: boolean };
export type SkipMsg = { t: 'skip'; g: string; n: number };
export type ResignMsg = { t: 'resign'; g: string };

export type Msg = OpenMsg | JoinMsg | LeaveMsg | CancelMsg | StartMsg | InMsg | SkipMsg | ResignMsg;

/** A message with what Potok says about its value. */
export type Entry<M extends Msg = Msg> = {
  id: number;
  /** `creator_id`. */
  by: number;
  name: string | null;
  /** `inserted_at` in ms; null for a value that came live (Potok sends no time then). */
  at: number | null;
  msg: M;
};

export const GAME_ID = /^[a-z0-9]{12}$/;
/** Characters an input piece is written in. */
const INPUT = /^[0-9a-z.,-]*$/;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const isInt = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

/** The largest profile id the app takes. */
const MAX_ID = Number.MAX_SAFE_INTEGER;

/** The message in a value's data, or null if it is not one. */
export function parseData(data: unknown): Msg | null {
  if (!isObject(data) || data.v !== 1 || typeof data.t !== 'string') return null;
  const g = data.g;
  if (typeof g !== 'string' || !GAME_ID.test(g)) return null;

  switch (data.t) {
    case 'open': {
      if (!isInt(data.seats, MIN_SEATS, MAX_SEATS) || !isInt(data.p, 1, MAX_ID)) return null;
      const r = data.r ?? 1;
      if (r !== 1 && r !== 2) return null;
      return { t: 'open', g, seats: data.seats, p: data.p, r };
    }
    case 'join':
      if (!isInt(data.p, 1, MAX_ID)) return null;
      return { t: 'join', g, p: data.p };
    case 'leave':
    case 'cancel':
    case 'start':
    case 'resign':
      return { t: data.t, g };
    case 'in': {
      if (!isInt(data.n, 0, MAX_TURNS) || !isInt(data.k, 0, MAX_PIECES)) return null;
      if (typeof data.d !== 'string' || data.d.length > MAX_DATA || !INPUT.test(data.d)) return null;
      const end = data.end ?? 0;
      if (end !== 0 && end !== 1) return null;
      return { t: 'in', g, n: data.n, k: data.k, d: data.d, end: end === 1 };
    }
    case 'skip':
      if (!isInt(data.n, 0, MAX_TURNS)) return null;
      return { t: 'skip', g, n: data.n };
    default:
      return null;
  }
}

/**
 * A message of the live room (`window.potok.broadcast`), never stored: ticks
 * of turn `n` from tick `s` on, in the input's tokens (`d`), sent by the
 * player of the turn every tenth of a second so the others see it at once.
 * The stored pieces stay the record; these only come sooner.
 */
export type LiveMsg = { g: string; n: number; s: number; d: string };

/** A live message, or null if it is not one. */
export function parseLive(data: unknown): LiveMsg | null {
  if (!isObject(data) || data.v !== 1 || data.t !== 'live') return null;
  const { g, n, s, d } = data;
  if (typeof g !== 'string' || !GAME_ID.test(g)) return null;
  if (!isInt(n, 0, MAX_TURNS) || !isInt(s, 0, MAX_TICKS)) return null;
  if (typeof d !== 'string' || d.length === 0 || d.length > MAX_DATA || !INPUT.test(d)) return null;
  return { g, n, s, d };
}

/** The entry of a value, or null if the value is not one of the app's messages. */
export function parseValue(value: PotokValue | PotokListedValue): Entry | null {
  const msg = parseData(value.data);
  if (!msg) return null;
  const listed = (value as Partial<PotokListedValue>).inserted_at;
  const at = typeof listed === 'string' ? Date.parse(listed) : NaN;
  return { id: value.id, by: value.creator_id, name: value.creator_username, at: Number.isFinite(at) ? at : null, msg };
}

/** The data to write for a message: `v` first, without empty fields; `end` only when true, as 1. */
export function encode(msg: Msg): PotokData {
  const data: PotokData = { v: 1 };
  for (const [key, value] of Object.entries(msg)) {
    if (value === null || value === undefined) continue;
    if (key === 'end') {
      if (value === true) data.end = 1;
      continue;
    }
    data[key] = value;
  }
  return data;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A game id from random bytes (12 of them or more). */
export function gameIdFrom(bytes: Uint8Array): string {
  let id = '';
  for (let i = 0; i < 12; i++) id += ALPHABET[bytes[i] % ALPHABET.length];
  return id;
}

export function newGameId(): string {
  return gameIdFrom(crypto.getRandomValues(new Uint8Array(12)));
}
