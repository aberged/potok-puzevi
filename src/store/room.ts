// The app's live room in Potok (`window.potok.joinLive`): who has Puževi open
// right now, and messages that reach the others at once and are never stored.
// The player of a turn streams its buttons there every tenth of a second
// (`LiveMsg`), so the others watch the turn as it is played; the pieces
// written every 3 s stay the record, and fill in whatever a message missed.
//
// A Potok without the room (older, or the preview) answers `unknown_method`,
// or has no `joinLive` at all: then the game runs on the pieces alone.

import { parseLive, type LiveMsg } from '../model/protocol';
import type { PotokLiveProfile } from '../potok';
import { state, update } from './state';

type LiveListener = (msg: LiveMsg, from: number) => void;

const listeners = new Set<LiveListener>();
let joined = false;
/**
 * The live messages of each game's latest turn, so a game screen opened in
 * the middle of a turn has its start at once instead of from the next piece.
 */
const recent = new Map<string, { n: number; messages: { msg: LiveMsg; from: number }[] }>();
const RECENT_MAX = 600;

function keep(msg: LiveMsg, from: number) {
  const kept = recent.get(msg.g);
  if (!kept || msg.n > kept.n) recent.set(msg.g, { n: msg.n, messages: [{ msg, from }] });
  else if (msg.n === kept.n && kept.messages.length < RECENT_MAX) kept.messages.push({ msg, from });
}

/** The live messages kept of a game's latest turn. */
export function recentLive(g: string): { msg: LiveMsg; from: number }[] {
  return recent.get(g)?.messages ?? [];
}

const presentOf = (profiles: PotokLiveProfile[]) => Object.fromEntries(profiles.map((p) => [p.profile_id, p.username]));

/** Joins the room once the viewer is known; quietly does nothing where Potok has none. */
export async function joinRoom() {
  const sdk = window.potok;
  if (typeof sdk.joinLive !== 'function') return;

  sdk.onPresence((profiles) => update((s) => (s.present = presentOf(profiles))));
  sdk.onBroadcast((message) => {
    const msg = parseLive(message.data);
    if (!msg) return;
    keep(msg, message.profile_id);
    listeners.forEach((listener) => {
      try {
        listener(msg, message.profile_id);
      } catch (error) {
        console.error(error);
      }
    });
  });

  const reply = await sdk.joinLive().catch(() => null);
  if (!reply?.ok) return;
  joined = true;
  update((s) => {
    s.room = true;
    s.present = presentOf(reply.profiles);
  });
}

/** Sends a live message; one that does not get through is filled in by the next piece. */
export function sendLive(msg: LiveMsg) {
  if (!joined) return;
  void window.potok.broadcast({ v: 1, t: 'live', ...msg }).catch(() => {});
}

export function onLive(listener: LiveListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a profile has the app open, as far as the room tells. */
export function isPresent(id: number): boolean {
  return id in state.present;
}
