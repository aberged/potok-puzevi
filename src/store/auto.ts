// What the viewer's client writes on its own: the skip of a turn whose player
// is gone. Only a player still in the game writes it, once the deadline has
// passed by this device's clock: first the team that plays next, then the
// others, 15 s apart, so usually one skip is written. The fold judges it by
// Potok's clock, and a skip that came too early is tried again a bit later.

import { liveSeat, skipDeadline, type Game } from '../model/table';
import { ingestValue, timeOf } from './data';
import { send } from './net';
import { state } from './state';

/** On top of the deadline: this device's clock may run a little fast. */
const MARGIN_MS = 3_000;
/** Between the players who may skip, in turn order. */
const STAGGER_MS = 15_000;
const RETRY_MS = 10_000;
const MAX_TRIES = 8;

type Plan = { timer: ReturnType<typeof setTimeout>; tries: number };
const plans = new Map<string, Plan>();

export function runAuto(game: Game) {
  const me = state.me;
  const turn = game.turn;
  if (!me || !turn || !state.complete[game.g] || game.phase !== 'playing') return;
  const seat = liveSeat(game, me.id);
  if (seat === null || seat === turn.team) return;

  const key = `${game.g}:${turn.n}`;
  if (plans.has(key)) return;

  const start = turn.startAt ?? timeOf(turn.startId);
  const deadline = start === null ? null : skipDeadline({ ...turn, startAt: start });
  if (deadline === null) return;

  // The teams after the one in play, in order: the first of them skips first.
  const count = game.teams.length;
  const order: number[] = [];
  for (let k = 1; k < count; k++) {
    const team = (turn.team + k) % count;
    if (game.teams[team].alive) order.push(team);
  }
  const rank = Math.max(0, order.indexOf(seat));
  const at = deadline + MARGIN_MS + rank * STAGGER_MS + Math.random() * 1_000;
  schedule(key, game.g, turn.n, at - Date.now(), 0);
}

function schedule(key: string, g: string, n: number, delay: number, tries: number) {
  const timer = setTimeout(() => void attempt(key, g, n, tries), Math.max(0, delay));
  plans.set(key, { timer, tries });
}

async function attempt(key: string, g: string, n: number, tries: number) {
  const game = state.games[g];
  const me = state.me;
  // Look again: the turn may be over, or the viewer out.
  if (!game || !me || game.phase !== 'playing' || game.turn?.n !== n || liveSeat(game, me.id) === null) return;

  const reply = await send({ t: 'skip', g, n });
  if (reply.ok) ingestValue(reply.value, true);
  // Still the same turn later (refused, or too early by Potok's clock): try again.
  if (tries + 1 < MAX_TRIES) schedule(key, g, n, RETRY_MS, tries + 1);
}
