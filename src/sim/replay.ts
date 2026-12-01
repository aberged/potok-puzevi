// Whole turns from their records: what the fold runs, and what the live game
// and the playback start from.

import { decode, type Token } from './input';
import { hashString } from './rng';
import { beginTurn, closeTurn, firstTeam, playTokens, settle, type TurnEnd } from './turn';
import { createWorld, type World } from './world';

/** How a turn was played: the pieces of its input, and the teams that leave when it ends. */
export type TurnRecord = { pieces: string[]; out: number[] };

export type TurnResult = { settleTicks: number; end: TurnEnd };

/** The world of a new game, at the start of its first turn. */
export function startWorld(g: string, teams: number): World {
  const world = createWorld(g, teams);
  beginTurn(world, firstTeam(world));
  return world;
}

/** The tokens of a turn's pieces, in order; a piece that does not read adds nothing. */
export function piecesTokens(pieces: string[]): Token[] {
  return pieces.flatMap((piece) => decode(piece) ?? []);
}

/** Plays a whole turn and starts the next one. */
export function playTurn(world: World, record: TurnRecord): TurnResult {
  for (const piece of record.pieces) playTokens(world, decode(piece) ?? []);
  const settleTicks = settle(world);
  return { settleTicks, end: closeTurn(world, record.out) };
}

/** A short name for the world after a turn: the name before it plus the record. */
export function nextSig(before: string, record: TurnRecord): string {
  const text = `${before}|${record.pieces.join('.')}|${record.out.join(',')}`;
  return hashString(text).toString(16).padStart(8, '0') + hashString(text, 0x2545f491).toString(16).padStart(8, '0');
}

export function startSig(g: string, teams: number): string {
  return nextSig(`start|${g}`, { pieces: [], out: [teams] });
}
