// The ticks of the turn on screen, one entry per tick from the turn's start:
// the choices made just before it (weapon, fuse, target) and the buttons held.
// Two sources fill it: the stored pieces, which are the record and always
// win, and the live messages of the room, which come sooner and fill only
// what the pieces have not reached yet. Playback takes the entries in order
// and waits at the first gap.

import { decode, type Token } from '../sim/input';

export type Choice = Exclude<Token, { k: 'tick' }>;
export type TickEntry = { choices: Choice[]; mask: number };

/** The ticks of `tokens`, with each choice on the tick after it; `carry` goes on the first. */
export function expand(tokens: Token[], carry: Choice[] = []): { entries: TickEntry[]; carry: Choice[] } {
  const entries: TickEntry[] = [];
  let choices = [...carry];
  for (const token of tokens) {
    if (token.k !== 'tick') {
      choices.push(token);
      continue;
    }
    for (let i = 0; i < token.n; i++) {
      entries.push({ choices, mask: token.mask });
      choices = [];
    }
  }
  return { entries, carry: choices };
}

export function sameEntry(a: TickEntry, b: TickEntry): boolean {
  return a.mask === b.mask && JSON.stringify(a.choices) === JSON.stringify(b.choices);
}

export class TickLog {
  private entries: (TickEntry | undefined)[] = [];
  private stored: boolean[] = [];
  /** The ticks the stored pieces cover, all from the start. */
  storedEnd = 0;
  private storedCarry: Choice[] = [];
  private piecesTaken = 0;

  get(tick: number): TickEntry | undefined {
    return this.entries[tick];
  }

  /** How many ticks from `tick` on are there to play without a gap. */
  ahead(tick: number): number {
    let n = 0;
    while (this.entries[tick + n]) n++;
    return n;
  }

  /**
   * Takes in the pieces not seen yet. Returns true when one says otherwise
   * than a live message about a tick already played (`played` ticks so far):
   * the view must then play the turn again from the pieces.
   */
  addPieces(pieces: string[], played: number): boolean {
    let differs = false;
    while (this.piecesTaken < pieces.length) {
      const { entries, carry } = expand(decode(pieces[this.piecesTaken++]) ?? [], this.storedCarry);
      this.storedCarry = carry;
      for (const entry of entries) {
        const tick = this.storedEnd++;
        const before = this.entries[tick];
        if (before && tick < played && !this.stored[tick] && !sameEntry(before, entry)) differs = true;
        this.entries[tick] = entry;
        this.stored[tick] = true;
      }
    }
    return differs;
  }

  /**
   * Takes in a live message about the ticks from `start` on; a stored tick
   * stays as it is. Returns true when it changes a tick already played (a
   * player who reloaded the page goes on from their last piece, and plays
   * those ticks anew): the view must then play the turn again.
   */
  addLive(start: number, data: string, played = 0): boolean {
    const tokens = decode(data);
    if (!tokens) return false;
    let differs = false;
    expand(tokens).entries.forEach((entry, i) => {
      const tick = start + i;
      if (this.stored[tick]) return;
      const before = this.entries[tick];
      if (before && tick < played && !sameEntry(before, entry)) differs = true;
      this.entries[tick] = entry;
    });
    return differs;
  }
}
