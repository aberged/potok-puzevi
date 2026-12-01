import './dev-theme.css';

// Dev only (main.ts imports it in its DEV block): several players in several
// tabs of one browser. The dev mock (potok-dev.ts, kept as the template has
// it) writes every plain value as its one profile and keeps new values in the
// tab that wrote them, so this replaces three calls of `window.potok`:
//
// - `insertValue` without a collection writes the row itself, under a lock,
//   into the mock's own storage (`potok-dev:values`) with the player as its
//   author, so the mock's listValues reads it back as Potok would. It keeps
//   Potok's write limit (30 in a row, refilled over 10 s).
// - `onNewValue` hears values from this tab and, over a BroadcastChannel,
//   from the others.
// - `getCurrentProfile` answers as the player.
//
// URL parameters:
// - `?igrac=ana`, `marko` or `jelena` plays that member (the default is the
//   mock's dev-user);
// - `?lag=400` delays every delivery by up to that many ms, out of order, the
//   live room's messages too;
// - `?drop=0.2` writes a value but loses the answer, as a call that timed out,
//   and loses that share of the live room's messages;
// - `?bezsobe=1` plays a Potok without the live room (no `joinLive`), as an
//   older one: the game runs on the pieces alone;
// - `?seed=demo` writes a few tables, once (Reset starts over);
// - `?provera=1` replays the golden game of src/sim/golden.ts and logs its
//   hash, to compare engines (Chrome, Safari, Firefox).

import { GOLDEN, goldenGame } from './sim/golden';
import { hashWorld } from './sim/world';
import { state } from './store/state';
import type { PotokListedValue, PotokLiveMessage, PotokSdk, PotokValue } from './potok';

const VALUES_KEY = 'potok-dev:values';
const SEEDED_KEY = 'pz-dev:seeded';
const CHANNEL = 'potok-dev:puzevi';

const params = new URLSearchParams(location.search);

const PLAYERS: Record<string, number> = { 'dev-user': 1, ana: 10, marko: 11, jelena: 12 };

const playerName = params.get('igrac') ?? 'dev-user';
const player = { username: playerName in PLAYERS ? playerName : 'dev-user', id: PLAYERS[playerName] ?? 1 };
const appParam = params.get('app');
const appId = appParam ? Number(appParam) : null;
const lag = Math.max(0, Number(params.get('lag')) || 0);
const drop = Math.max(0, Math.min(1, Number(params.get('drop')) || 0));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function readRows(): PotokListedValue[] {
  try {
    const rows = JSON.parse(localStorage.getItem(VALUES_KEY) ?? '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writeRows(rows: PotokListedValue[]) {
  localStorage.setItem(VALUES_KEY, JSON.stringify(rows));
}

/** One tab at a time reads, numbers and writes the rows. */
async function withLock<T>(task: () => T): Promise<T> {
  if (!navigator.locks) return task();
  return navigator.locks.request('potok-dev:values', async () => task());
}

function row(data: object, who: { id: number; username: string }, id: number, when: string): PotokListedValue {
  return {
    id,
    content: 'data:',
    data: data as PotokListedValue['data'],
    content_format: 'markdown',
    is_data: true,
    group_id: 1,
    parent_id: null,
    creator_id: who.id,
    creator_username: who.username,
    description_id: appId,
    inserted_at: when,
    updated_at: when,
  };
}

/** A value as Potok sends it live: without its times. */
function live(listed: PotokListedValue): PotokValue {
  return {
    id: listed.id,
    content: listed.content,
    data: listed.data,
    content_format: listed.content_format,
    is_data: listed.is_data,
    group_id: listed.group_id,
    parent_id: listed.parent_id,
    creator_id: listed.creator_id,
    creator_username: listed.creator_username,
    description_id: listed.description_id,
  };
}

const listeners = new Map<(value: PotokValue) => void, boolean>();

function deliver(value: PotokValue) {
  setTimeout(
    () => {
      const own = value.description_id === appId;
      listeners.forEach((allApps, listener) => {
        if (!own && !allApps) return;
        try {
          listener(value);
        } catch (error) {
          console.error(error);
        }
      });
    },
    lag ? Math.random() * lag : 0,
  );
}

// Potok's write limit: 30 in a row, refilled over 10 s.
let tokens = 30;
let refilled = Date.now();
function takeWrite(): boolean {
  const now = Date.now();
  tokens = Math.min(30, tokens + ((now - refilled) * 30) / 10_000);
  refilled = now;
  if (tokens < 1) return false;
  tokens -= 1;
  return true;
}

export function installDevPlayers() {
  // For the console and for tests: the app's state.
  (window as unknown as { pz: typeof state }).pz = state;

  const sdk = window.potok as PotokSdk;
  const insertValue = sdk.insertValue.bind(sdk);
  const getCurrentProfile = sdk.getCurrentProfile.bind(sdk);
  const channel = new BroadcastChannel(CHANNEL);

  channel.onmessage = (event: MessageEvent) => {
    if (event.data?.kind === 'value') deliver(event.data.value as PotokValue);
    if (event.data?.kind === 'reset') location.reload();
  };

  sdk.getCurrentProfile = async () => {
    const profile = await getCurrentProfile();
    if (!profile || player.id === 1) return profile;
    return {
      ...profile,
      id: player.id,
      username: player.username,
      profile_picture_url: `https://api.dicebear.com/9.x/thumbs/svg?seed=${player.username}`,
      admin: false,
    };
  };

  sdk.insertValue = (async (data: unknown, options?: { collection?: string }) => {
    if (options?.collection) return insertValue(data as object, options as { collection: string });

    const parsed: unknown = typeof data === 'string' ? JSON.parse(data || 'null') : data;
    if (!isObject(parsed)) return { ok: false, error: 'invalid_value', message: 'Could not create value.' };
    if (!takeWrite()) return { ok: false, error: 'rate_limited' };

    const written = await withLock(() => {
      const rows = readRows();
      const next = row(parsed, player, rows.reduce((max, r) => Math.max(max, r.id), 0) + 1, new Date().toISOString());
      rows.push(next);
      writeRows(rows);
      return next;
    });

    const value = live(written);
    deliver(value);
    channel.postMessage({ kind: 'value', value });

    if (drop && Math.random() < drop) {
      await sleep(1_500);
      throw new Error('[potok-dev] the value was written, but its answer was lost (?drop)');
    }
    if (lag) await sleep(Math.random() * lag);
    return { ok: true, value };
  }) as PotokSdk['insertValue'];

  if (params.get('bezsobe') === '1') {
    const room = sdk as Partial<PotokSdk>;
    delete room.joinLive;
    delete room.leaveLive;
    delete room.broadcast;
    delete room.onBroadcast;
    delete room.onPresence;
  } else {
    // The live room is the mock's own (BroadcastChannel); here it only gets late and loses messages.
    const onBroadcast = sdk.onBroadcast.bind(sdk);
    sdk.onBroadcast = ((listener: (message: PotokLiveMessage) => void) =>
      onBroadcast((message) => {
        if (drop && Math.random() < drop) return;
        setTimeout(() => listener(message), lag ? Math.random() * lag : 0);
      })) as PotokSdk['onBroadcast'];
  }

  sdk.onNewValue = ((listener: (value: PotokValue) => void, options: { scope?: 'group' } = {}) => {
    listeners.set(listener, options.scope === 'group');
    return () => listeners.delete(listener);
  }) as PotokSdk['onNewValue'];

  devBar(channel);
}

/** Starts over in every tab: no values, no seed. */
function reset(channel: BroadcastChannel) {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key && (key === VALUES_KEY || key === SEEDED_KEY)) localStorage.removeItem(key);
  }
  channel.postMessage({ kind: 'reset' });
  location.reload();
}

/** A small bar: who plays in this tab, a link to each other player, and Reset. */
function devBar(channel: BroadcastChannel) {
  const bar = document.createElement('div');
  bar.id = 'pz-dev-bar';
  bar.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:100;display:flex;gap:6px;align-items:center;padding:4px 8px;border-radius:999px;' +
    'font:12px/1.4 system-ui,sans-serif;background:rgb(0 0 0 / .72);color:#fff;';
  const label = document.createElement('span');
  label.textContent = `dev · ${player.username}`;
  bar.append(label);

  for (const name of Object.keys(PLAYERS)) {
    if (name === player.username) continue;
    const link = document.createElement('a');
    const url = new URL(location.href);
    url.searchParams.set('igrac', name);
    link.href = url.toString();
    link.target = '_blank';
    link.textContent = name;
    link.style.cssText = 'color:#93c5fd;text-decoration:underline;';
    bar.append(link);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Reset';
  button.style.cssText = 'margin-left:4px;padding:0 8px;border-radius:999px;background:#ef4444;color:#fff;';
  button.addEventListener('click', () => reset(channel));
  bar.append(button);
  document.body.append(bar);
}

/**
 * `?seed=demo`, once: Jelena's open table for three with Marko seated, an old
 * table nobody started, and a finished game of Ana against Marko.
 */
export function seedDevGames() {
  if (params.get('seed') !== 'demo' || localStorage.getItem(SEEDED_KEY)) return;

  const ana = { id: 10, username: 'ana' };
  const marko = { id: 11, username: 'marko' };
  const jelena = { id: 12, username: 'jelena' };
  const rows = readRows();
  let id = rows.reduce((max, r) => Math.max(max, r.id), 0) + 1;
  const now = Date.now();
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const add = (who: typeof ana, data: object, minutes: number) => rows.push(row({ v: 1, ...data }, who, id++, ago(minutes)));

  // Jelena waits for one more at a table for three.
  add(jelena, { t: 'open', g: 'demoopen3pl1', seats: 3, p: jelena.id }, 4);
  add(marko, { t: 'join', g: 'demoopen3pl1', p: marko.id }, 3);

  // A table from two hours ago nobody started: too old for the lobby.
  add(marko, { t: 'open', g: 'demostaleold', seats: 2, p: marko.id }, 120);

  // Ana and Marko, over: Marko left during the first turn.
  add(ana, { t: 'open', g: 'demofinished', seats: 2, p: ana.id }, 50);
  add(marko, { t: 'join', g: 'demofinished', p: marko.id }, 49);
  add(marko, { t: 'resign', g: 'demofinished' }, 48);

  writeRows(rows);
  localStorage.setItem(SEEDED_KEY, '1');
}

/** `?provera=1`: the golden game, replayed in this engine. */
export function runDevCheck() {
  if (params.get('provera') !== '1') return;
  const started = performance.now();
  const hash = hashWorld(goldenGame());
  const ms = Math.round(performance.now() - started);
  const ok = hash === GOLDEN;
  console[ok ? 'info' : 'error'](`[puzevi] golden game: ${hash} (expected ${GOLDEN}) ${ok ? 'OK' : 'DIFFERENT'} in ${ms} ms`);
  alert(`Puževi, zlatna partija: ${hash} ${ok ? '✓ isto' : '✗ RAZLIČITO od ' + GOLDEN} (${ms} ms)`);
}
