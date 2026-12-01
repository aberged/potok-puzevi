// A turn as it was played: the buttons held at every tick, and a few choices
// in between. Written as tokens joined by dots:
//
// - `<mask>` or `<mask>-<n>`: the buttons in `mask` (a decimal number, the
//   bits below) held for one tick, or for n ticks (n in base 36);
// - `w<0-4>`: picks a weapon;
// - `f<1-5>`: sets a grenade's fuse, in seconds;
// - `t<x>,<y>`: the teleport target, in pixels (base 36).
//
// `0-2s.4-a.0-1e.w1.f2.32-1r.0-50` reads: wait 100 ticks, aim up for 10,
// wait 50, pick the grenade with a 2 s fuse, hold fire for 63 ticks, then
// crawl nowhere for 180. Anything else is not a turn at all.

import { FUSE_MAX, FUSE_MIN, RETREAT_TICKS, TURN_TICKS } from './config';

export const LEFT = 1;
export const RIGHT = 2;
export const UP = 4;
export const DOWN = 8;
export const JUMP = 16;
export const FIRE = 32;
export const MAX_MASK = 63;

/** More ticks than any turn can use: whatever lies past them is ignored anyway. */
export const MAX_TICKS = TURN_TICKS + RETREAT_TICKS;
export const MAX_DATA = 4_000;

export type Token =
  | { k: 'tick'; mask: number; n: number }
  | { k: 'weapon'; id: number }
  | { k: 'fuse'; s: number }
  | { k: 'target'; x: number; y: number };

const SEGMENT = /^(\d{1,2})(?:-([0-9a-z]{1,3}))?$/;
const WEAPON = /^w([0-4])$/;
const FUSE = /^f([1-9])$/;
const TARGET = /^t([0-9a-z]{1,3}),([0-9a-z]{1,3})$/;

/** The tokens of one piece of a turn, or null if it is not one. */
export function decode(data: string): Token[] | null {
  if (data.length === 0) return [];
  if (data.length > MAX_DATA) return null;
  const tokens: Token[] = [];
  let ticks = 0;
  for (const part of data.split('.')) {
    let m = SEGMENT.exec(part);
    if (m) {
      const mask = Number(m[1]);
      const n = m[2] === undefined ? 1 : parseInt(m[2], 36);
      if (mask > MAX_MASK || n < 1 || String(mask) !== m[1]) return null;
      ticks += n;
      if (ticks > MAX_TICKS) return null;
      tokens.push({ k: 'tick', mask, n });
      continue;
    }
    if ((m = WEAPON.exec(part))) {
      tokens.push({ k: 'weapon', id: Number(m[1]) });
      continue;
    }
    if ((m = FUSE.exec(part))) {
      const s = Number(m[1]);
      if (s < FUSE_MIN || s > FUSE_MAX) return null;
      tokens.push({ k: 'fuse', s });
      continue;
    }
    if ((m = TARGET.exec(part))) {
      tokens.push({ k: 'target', x: parseInt(m[1], 36), y: parseInt(m[2], 36) });
      continue;
    }
    return null;
  }
  return tokens;
}

export function encode(tokens: Token[]): string {
  return tokens
    .map((token) => {
      switch (token.k) {
        case 'tick':
          return token.n === 1 ? String(token.mask) : `${token.mask}-${token.n.toString(36)}`;
        case 'weapon':
          return `w${token.id}`;
        case 'fuse':
          return `f${token.s}`;
        case 'target':
          return `t${token.x.toString(36)},${token.y.toString(36)}`;
      }
    })
    .join('.');
}

/** Adds a token, joining it to the last one when both are ticks of the same mask. */
export function append(tokens: Token[], token: Token) {
  const last = tokens.at(-1);
  if (token.k === 'tick' && last?.k === 'tick' && last.mask === token.mask) last.n += token.n;
  else tokens.push(token.k === 'tick' ? { ...token } : token);
}

export function tickCount(tokens: Token[]): number {
  return tokens.reduce((sum, token) => sum + (token.k === 'tick' ? token.n : 0), 0);
}
