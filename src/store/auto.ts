// What the viewer's client writes on its own: the skip of a turn whose player
// is gone. Only a player still in the game writes it, once a deadline has
// passed by this device's clock: the turn's time, or (rules 2) 20 s without a
// piece from its player. First the team that plays next, then the others, a
// few seconds apart, so usually one skip is written. The fold judges it by
// Potok's clock, and a skip that came too early is tried again a bit later.
//
// A new piece moves the deadline, so the plan is made anew for every piece.

import { liveSeat, skipDeadline, type Game, type Turn } from '../model/table';
import { ingestValue, timeOf } from './data';
import { send } from './net';
import { state } from './state';

/** On top of the deadline: this device's clock may run a little fast. */
const MARGIN_MS = 2_000;
/** Between the players who may skip, in turn order. */
const STAGGER_MS = 5_000;
const RETRY_MS = 8_000;
const MAX_TRIES = 8;

const plans = new Map<string, ReturnType<typeof setTimeout>>();

/** What makes a turn's deadline: its number and its player's last piece. */
const planKey = (g: string, turn: Turn) => `${g}:${turn.n}:${turn.activity?.id ?? 0}`;

export function runAuto(game: Game) {
  const me = state.me;
  const turn = game.turn;
  if (!me || !turn || !state.complete[game.g] || game.phase !== 'playing') return;
  const seat = liveSeat(game, me.id);
  if (seat === null || seat === turn.team) return;

  const key = planKey(game.g, turn);
  if (plans.has(key)) return;

  // A value that came live has no time from Potok: when this tab saw it will do.
  const withTimes: Turn = {
    ...turn,
    startAt: turn.startAt ?? timeOf(turn.startId),
    activity: turn.activity && { ...turn.activity, at: turn.activity.at ?? timeOf(turn.activity.id) },
  };
  const deadline = skipDeadline(game, withTimes);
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
  schedule(key, game.g, at - Date.now(), 0);
}

function schedule(key: string, g: string, delay: number, tries: number) {
  plans.set(
    key,
    setTimeout(() => void attempt(key, g, tries), Math.max(0, delay)),
  );
}

/** The turn still stands as the plan found it: same turn, no piece since. */
function stillDue(key: string, g: string): Game | null {
  const game = state.games[g];
  const me = state.me;
  if (!game?.turn || !me || game.phase !== 'playing' || liveSeat(game, me.id) === null) return null;
  return planKey(g, game.turn) === key ? game : null;
}

async function attempt(key: string, g: string, tries: number) {
  const game = stillDue(key, g);
  if (!game) return;

  const reply = await send({ t: 'skip', g, n: game.turn!.n });
  if (reply.ok) ingestValue(reply.value, true);
  // Still the same turn later (refused, or too early by Potok's clock): try again.
  if (tries + 1 < MAX_TRIES) schedule(key, g, RETRY_MS, tries + 1);
}
