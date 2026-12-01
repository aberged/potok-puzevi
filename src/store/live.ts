// The pieces of the viewer's own turn, on their way to Potok. The game screen
// cuts a piece every 3 s and at the shot; this queue sends them one by one, in
// order, and sends a piece again (the very same piece) until Potok takes it:
// a piece names its turn and number, so a copy that did get through is
// ignored by the fold. Pieces of a turn that is over are dropped.

import { hopeless, send, sendError } from './net';
import { ingestValue } from './data';
import { state, toast, update } from './state';

export type Piece = { g: string; n: number; k: number; d: string; end: boolean };

const queue: Piece[] = [];
let pumping = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function queuePiece(piece: Piece) {
  queue.push(piece);
  update(() => {});
  void pump();
}

/** The viewer's pieces of turn n not yet taken by Potok, in order. */
export function pendingPieces(g: string, n: number): Piece[] {
  return queue.filter((piece) => piece.g === g && piece.n === n);
}

export function unsent(g: string): number {
  return queue.filter((piece) => piece.g === g).length;
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length > 0) {
      const piece = queue[0];
      const game = state.games[piece.g];
      if (game && (game.phase !== 'playing' || game.turn === null || game.turn.n !== piece.n)) {
        queue.shift();
        continue;
      }
      const reply = await send({ t: 'in', g: piece.g, n: piece.n, k: piece.k, d: piece.d, end: piece.end });
      if (reply.ok) {
        queue.shift();
        ingestValue(reply.value, true);
        update(() => {});
        continue;
      }
      if (hopeless(reply.error)) {
        toast(sendError(reply.error), 'error');
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].g === piece.g) queue.splice(i, 1);
        continue;
      }
      await sleep(reply.error === 'rate_limited' ? 2_000 : 1_200);
    }
  } finally {
    pumping = false;
  }
}
