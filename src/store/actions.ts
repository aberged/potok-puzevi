// What the viewer does at the table. Every write goes through `write`, which
// shows what went wrong and takes the answer in right away (Potok sends the
// same value live a moment later, and that copy is dropped by its id). An
// action that is on its way is `busy`, so a second tap does nothing.

import { MAX_SEATS, MIN_SEATS, newGameId, RULES, type Msg } from '../model/protocol';
import { seatOf } from '../model/table';
import { fetchGame, ingestValue } from './data';
import { send, sendError } from './net';
import { state, toast, update } from './state';

async function run(key: string, task: () => Promise<void>) {
  if (state.busy[key]) return;
  update((s) => (s.busy[key] = true));
  try {
    await task();
  } finally {
    update((s) => delete s.busy[key]);
  }
}

async function write(msg: Msg): Promise<boolean> {
  const reply = await send(msg);
  if (!reply.ok) {
    toast(sendError(reply.error), 'error');
    return false;
  }
  ingestValue(reply.value, true);
  return true;
}

/**
 * The table on screen, kept on the device per profile: Potok reloads the app
 * after a lost connection, and a live game should come back as it was.
 */
const screenKey = () => `pz:screen:${state.me?.id ?? 0}`;
/** A table kept longer ago than this is not reopened. */
const SCREEN_TTL_MS = 30 * 60 * 1000;

function keepScreen(g: string | null) {
  try {
    if (g) localStorage.setItem(screenKey(), JSON.stringify({ g, at: Date.now() }));
    else localStorage.removeItem(screenKey());
  } catch {
    // Without storage, a reload just starts in the lobby.
  }
}

/** The table the viewer had open just before a reload, if any. */
export function keptScreen(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(screenKey()) ?? 'null') as { g?: unknown; at?: unknown } | null;
    if (!kept || typeof kept.g !== 'string' || typeof kept.at !== 'number') return null;
    return Date.now() - kept.at < SCREEN_TTL_MS ? kept.g : null;
  } catch {
    return null;
  }
}

export function showLobby() {
  keepScreen(null);
  update((s) => {
    s.screen = { kind: 'lobby' };
    s.dialog = null;
    s.hud = null;
  });
}

export function showTable(g: string) {
  keepScreen(g);
  update((s) => {
    s.screen = { kind: 'table', g };
    s.dialog = null;
  });
  if (!state.complete[g]) void fetchGame(g);
}

export function closeDialog() {
  update((s) => (s.dialog = null));
}

export function openNewDialog(seats = 2) {
  update((s) => (s.dialog = { kind: 'new', seats, g: newGameId() }));
}

export function chooseSeats(seats: number) {
  update((s) => {
    if (s.dialog?.kind === 'new') s.dialog.seats = Math.max(MIN_SEATS, Math.min(MAX_SEATS, seats));
  });
}

export function openHelp() {
  update((s) => (s.dialog = { kind: 'help' }));
}

/** Opens the table of the dialog; its id was made with the dialog, so a retry opens the same table. */
export function confirmNew() {
  const dialog = state.dialog;
  const me = state.me;
  if (dialog?.kind !== 'new' || !me) return;
  void run('open', async () => {
    if (await write({ t: 'open', g: dialog.g, seats: dialog.seats, p: me.id, r: RULES })) showTable(dialog.g);
  });
}

/**
 * Sits down at a table, and goes to it at once: a write whose answer got lost
 * may well have gone through, and the table shows whether the viewer sits.
 */
export function join(g: string) {
  const me = state.me;
  if (!me) return;
  showTable(g);
  void run(`join:${g}`, async () => void (await write({ t: 'join', g, p: me.id })));
}

export function leave(g: string) {
  void run(`leave:${g}`, async () => void (await write({ t: 'leave', g })));
}

export function cancelTable(g: string) {
  void run(`cancel:${g}`, async () => void (await write({ t: 'cancel', g })));
}

export function startGame(g: string) {
  void run(`start:${g}`, async () => void (await write({ t: 'start', g })));
}

export function askResign(g: string) {
  update((s) => (s.dialog = { kind: 'resign', g }));
}

export function resign(g: string) {
  void run(`resign:${g}`, async () => {
    if (await write({ t: 'resign', g })) closeDialog();
  });
}

/** After a game: a new table for as many players, which the others may join. */
export function playAgain(g: string) {
  const game = state.games[g];
  if (!game || seatOf(game, state.me?.id) === null) return;
  openNewDialog(game.players.length);
}
