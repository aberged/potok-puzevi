// Reading. The listener for new values comes first, so nothing written while
// the lists load is missed; every value goes into its game's entries (one per
// id) and the game is folded again from all of them, so values may arrive in
// any order and any number of times.
//
// The lobby reads the newest tables, then every value back to the open of
// the 30th newest, so those games are whole. The viewer's own older games are
// then read one by one. A game opened from a value is read whole when needed.

import { lobbyCutoff } from '../model/lobby';
import { parseValue, type Entry } from '../model/protocol';
import { foldGame, newSimCache, type Game, type SimCache } from '../model/table';
import type { PotokError, PotokListedValue, PotokListOptions, PotokValue } from '../potok';
import { keptScreen, showTable } from './actions';
import { runAuto } from './auto';
import { joinRoom } from './room';
import { state, update, type Phase } from './state';

const PAGE = 200;
/** The most values the first loading reads for the lobby. */
const WINDOW = 4_000;
/** The viewer's older games, read after the lobby. */
const OLDER_GAMES = 10;
/** A game is never longer than this many pages. */
const GAME_PAGES = 15;

/** Every entry of every game: `g` → id → entry. */
const entries = new Map<string, Map<number, Entry>>();
/** What the simulation learned about each game. */
const caches = new Map<string, SimCache>();
/** When this tab first saw each value (ms), for values that came without Potok's time. */
const seen = new Map<number, number>();
/** Skips (by id) a game was read again for, to learn the times that judge them. */
const timedSkips = new Set<number>();

export function simCache(g: string): SimCache {
  let cache = caches.get(g);
  if (!cache) {
    cache = newSimCache();
    caches.set(g, cache);
  }
  return cache;
}

/** When a value happened: Potok's time, or else when this tab first saw it. */
export function timeOf(id: number): number | null {
  for (const known of entries.values()) {
    const entry = known.get(id);
    if (entry?.at != null) return entry.at;
  }
  return seen.get(id) ?? null;
}

function errorPhase(error: PotokError['error']): Phase {
  if (error === 'unknown_method') return 'outdated';
  if (error === 'preview') return 'previewFrame';
  if (error === 'not_a_member' || error === 'forbidden') return 'denied';
  return 'failed';
}

type ListReply = { ok: true; values: PotokListedValue[]; has_more: boolean } | PotokError;

async function list(options: PotokListOptions): Promise<ListReply> {
  try {
    return await window.potok.listValues(options);
  } catch {
    return { ok: false, error: 'timeout' };
  }
}

export async function boot() {
  update((s) => (s.phase = 'loading'));

  const profile = await window.potok.getCurrentProfile().catch(() => undefined);
  if (profile === undefined) {
    update((s) => (s.phase = 'failed'));
    return;
  }
  if (profile === null) {
    update((s) => (s.phase = 'guest'));
    return;
  }
  update((s) => (s.me = { id: profile.id, name: profile.username }));

  void window.potok
    .getGroup()
    .then((reply) => reply.ok && update((s) => (s.groupName = reply.group.name)))
    .catch(() => {});

  window.potok.onNewValue((value) => ingestValue(value, true));
  void joinRoom();
  // Back to the table the viewer had open before a reload (a lost connection, say).
  const kept = keptScreen();
  if (kept) showTable(kept);
  await loadLobby();
}

export async function loadLobby() {
  const me = state.me;
  if (!me) return;
  update((s) => (s.loadingLobby = true));

  const opens = await list({ match: { v: 1, t: 'open' }, orderDir: 'desc', limit: 100 });
  if (!opens.ok) {
    update((s) => {
      s.phase = errorPhase(opens.error);
      s.loadingLobby = false;
    });
    return;
  }
  opens.values.forEach((value) => ingestValue(value));

  // Every value from the newest down to `covered` is read, so a game opened at or above it is whole.
  let covered = 0;
  const cutoff = lobbyCutoff(opens.values.map((value) => value.id));
  if (cutoff !== null) {
    let beforeId: number | undefined;
    let count = 0;
    for (;;) {
      const page = await list({ orderDir: 'desc', limit: PAGE, ...(beforeId ? { beforeId } : {}) });
      if (!page.ok) {
        covered = beforeId ?? Number.MAX_SAFE_INTEGER;
        break;
      }
      page.values.forEach((value) => ingestValue(value));
      count += page.values.length;
      const lowest = page.values.at(-1)?.id;
      if (!page.has_more || lowest === undefined) {
        covered = 0;
        break;
      }
      covered = lowest;
      if (lowest <= cutoff || count >= WINDOW) break;
      beforeId = lowest;
    }
  }

  await settled();
  update((s) => {
    for (const game of Object.values(s.games)) if (game.openId >= covered) s.complete[game.g] = true;
    s.phase = 'ready';
  });
  Object.keys(state.complete).forEach(refold);

  const wanted = new Set<string>();
  const mine = await Promise.all([
    list({ match: { v: 1, t: 'open', p: me.id }, orderDir: 'desc', limit: OLDER_GAMES / 2 }),
    list({ match: { v: 1, t: 'join', p: me.id }, orderDir: 'desc', limit: OLDER_GAMES / 2 }),
  ]);
  for (const reply of mine) {
    if (!reply.ok) continue;
    for (const value of reply.values) {
      const entry = parseValue(value);
      if (entry && entry.by === me.id) wanted.add(entry.msg.g);
    }
  }

  const older = [...wanted].filter((g) => !state.complete[g]).slice(0, OLDER_GAMES);
  for (const g of older) await fetchGame(g);
  update((s) => (s.loadingLobby = false));

  // Values of unknown games that came live while the lobby loaded.
  for (const g of entries.keys()) if (!state.games[g] && !state.complete[g]) void fetchGame(g);
}

/** Reads one game whole. */
export async function fetchGame(g: string): Promise<boolean> {
  if (state.fetching[g]) return false;
  update((s) => (s.fetching[g] = true));

  let ok = true;
  let afterId: number | undefined;
  for (let page = 0; page < GAME_PAGES; page++) {
    const reply = await list({ match: { v: 1, g }, orderDir: 'asc', limit: PAGE, ...(afterId ? { afterId } : {}) });
    if (!reply.ok) {
      ok = false;
      break;
    }
    reply.values.forEach((value) => ingestValue(value));
    const last = reply.values.at(-1)?.id;
    if (!reply.has_more || last === undefined) break;
    afterId = last;
  }

  update((s) => {
    delete s.fetching[g];
    if (ok) s.complete[g] = true;
  });
  refold(g);
  return ok;
}

/** Takes in a value, from a list, from Potok live, or as the answer to the viewer's own write. */
export function ingestValue(value: PotokValue | PotokListedValue, live = false) {
  const entry = parseValue(value);
  if (!entry) return;
  const g = entry.msg.g;
  if (!seen.has(entry.id)) seen.set(entry.id, Date.now());

  let known = entries.get(g);
  const unknownGame = !known;
  if (!known) {
    known = new Map();
    entries.set(g, known);
  }
  const before = known.get(entry.id);
  if (before && !(before.at === null && entry.at !== null)) return;
  known.set(entry.id, entry);

  if (live && unknownGame) {
    // A table opened right now has nothing before it; any other value of an unknown game needs its history.
    if (entry.msg.t === 'open') update((s) => (s.complete[g] = true));
    else if (!state.loadingLobby) void fetchGame(g);
  }
  refold(g);
}

const dirty = new Set<string>();
let flushing: Promise<void> | null = null;

/** Folds the game again, together with the others that changed in the same task. */
function refold(g: string) {
  dirty.add(g);
  flushing ??= Promise.resolve().then(flush);
}

/** Waits for the folds already asked for. */
const settled = () => flushing ?? Promise.resolve();

/** A slice of folding before the page gets a frame. */
const SLICE_MS = 12;

/**
 * Folds the games that changed: the one on screen first, the rest in slices,
 * since a game whose turns were never played on this device plays them all
 * out once, and the page should stay alive meanwhile.
 */
async function flush() {
  let sliceStart = performance.now();
  while (dirty.size > 0) {
    const onScreen = state.screen.kind === 'table' ? state.screen.g : null;
    const g = onScreen !== null && dirty.has(onScreen) ? onScreen : (dirty.values().next().value as string);
    dirty.delete(g);
    foldOne(g);
    if (dirty.size > 0 && performance.now() - sliceStart > SLICE_MS) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      sliceStart = performance.now();
    }
  }
  flushing = null;
}

function foldOne(g: string) {
  let game: Game | null = null;
  try {
    game = foldGame(entries.get(g)?.values() ?? [], simCache(g));
  } catch (error) {
    console.error('[puzevi] fold', g, error);
  }
  update((s) => {
    if (game) s.games[g] = game;
    else delete s.games[g];
  });
  if (!game) return;
  if (game.needsTimes) readTimes(game.g);
  runAuto(game);
}

/**
 * A skip could not be judged: it, or the value that started its turn, came
 * live, without Potok's time. Reads the game again, once per skip.
 */
function readTimes(g: string) {
  if (!state.complete[g] || state.fetching[g]) return;
  const skips = [...(entries.get(g)?.values() ?? [])].filter((entry) => entry.msg.t === 'skip');
  const fresh = skips.filter((entry) => !timedSkips.has(entry.id));
  if (fresh.length === 0) return;
  fresh.forEach((entry) => timedSkips.add(entry.id));
  void fetchGame(g);
}
