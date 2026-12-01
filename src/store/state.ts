// One state for the whole app and one way to change it. Every change draws the
// page again on the next frame; lit-html touches only what changed. The game's
// canvas draws itself (src/game/), and only its numbers for the HUD live here.

import type { Game } from '../model/table';

export type Phase = 'loading' | 'failed' | 'outdated' | 'previewFrame' | 'denied' | 'guest' | 'ready';

export type Me = { id: number; name: string };

export type Screen = { kind: 'lobby' } | { kind: 'table'; g: string };

export type Dialog = { kind: 'new'; seats: number; g: string } | { kind: 'resign'; g: string } | { kind: 'help' };

/** What the HUD shows of the game on screen; written by the game screen, a few times a second at most. */
export type Hud = {
  g: string;
  /** Whose turn the screen shows, and whether it is the viewer's own, played live. */
  team: number;
  live: boolean;
  /** Seconds left: to act, or to crawl away after firing. */
  seconds: number;
  retreat: boolean;
  wind: number;
  weapon: number;
  fuse: number;
  /** 0 to 100 while fire is held. */
  charge: number;
  ammo: number[];
  /** Health of each team, in the world on screen. */
  hp: number[];
  /** The world on screen is behind the game (playback). */
  behind: boolean;
  /** Dev only: the hash of the world on screen at the start of its turn. */
  hash: string;
  /** Seconds until the turn in play may be skipped, by this device's clock; null when not known. */
  skipIn: number | null;
  teleportTarget: boolean;
};

export type State = {
  phase: Phase;
  me: Me | null;
  groupName: string;

  /** Every known game, by `g`. */
  games: Record<string, Game>;
  /** Games whose whole history is loaded. */
  complete: Record<string, true>;
  /** Games being read from the list. */
  fetching: Record<string, true>;
  /** The first loading of the lobby is still on its way. */
  loadingLobby: boolean;

  screen: Screen;
  dialog: Dialog | null;
  /** Actions on their way, so a second tap does not send them again. */
  busy: Record<string, true>;
  toast: { text: string; kind: 'ok' | 'error' } | null;
  now: number;
  hud: Hud | null;
  /** The viewer is in the app's live room (store/room.ts). */
  room: boolean;
  /** Who has the app open, profile id -> username, as the live room says. */
  present: Record<number, string>;
};

export const state: State = {
  phase: 'loading',
  me: null,
  groupName: '',

  games: {},
  complete: {},
  fetching: {},
  loadingLobby: false,

  screen: { kind: 'lobby' },
  dialog: null,
  busy: {},
  toast: null,
  now: Date.now(),
  hud: null,
  room: false,
  present: {},
};

let draw: () => void = () => {};
let scheduled = false;

export function onChange(render: () => void) {
  draw = render;
}

/** Changes the state and draws on the next frame. */
export function update(change: (current: State) => void) {
  change(state);
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    draw();
  });
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, kind: 'ok' | 'error' = 'ok') {
  update((s) => (s.toast = { text, kind }));
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => update((s) => (s.toast = null)), kind === 'error' ? 6_000 : 3_500);
}
