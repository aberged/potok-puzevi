// The golden game: a few scripted turns, with every weapon, and the hash of
// the world they end in. The tests check it in Node, and `?provera=1` in dev
// checks it in a browser, so any engine that plays it differently shows up.
// Change GOLDEN only on purpose: every recorded game replays differently after.

import { playTurn, startWorld, type TurnRecord } from './replay';
import type { World } from './world';

export const GOLDEN = '5b0b77dc';

const RECORDS: TurnRecord[] = [
  { pieces: ['0-1e.4-f.32-28', '0-5k'], out: [] },
  { pieces: ['2-1e.w1.f2.8-5.32-10', '1-50'], out: [] },
  { pieces: ['w2.32.1-50'], out: [] },
  { pieces: ['16.0-10.16.0-20.32-3c'], out: [] },
  { pieces: ['w3.tc8,5k.32'], out: [] },
  { pieces: ['4-a.32-1r', '0-50'], out: [] },
  { pieces: [], out: [] },
];

export function goldenGame(): World {
  const world = startWorld('goldengame01', 2);
  for (const record of RECORDS) playTurn(world, record);
  return world;
}
