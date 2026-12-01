import { describe, expect, it } from 'vitest';
import { encode, gameIdFrom, parseData, parseLive } from './protocol';

const g = 'abcdefghij12';

describe('protocol', () => {
  it('reads every message', () => {
    expect(parseData({ v: 1, t: 'open', g, seats: 3, p: 10 })).toEqual({ t: 'open', g, seats: 3, p: 10, r: 1 });
    expect(parseData({ v: 1, t: 'open', g, seats: 2, p: 10, r: 2 })).toEqual({ t: 'open', g, seats: 2, p: 10, r: 2 });
    expect(parseData({ v: 1, t: 'join', g, p: 11 })).toEqual({ t: 'join', g, p: 11 });
    for (const t of ['leave', 'cancel', 'start', 'resign']) expect(parseData({ v: 1, t, g })).toEqual({ t, g });
    expect(parseData({ v: 1, t: 'in', g, n: 0, k: 2, d: '0-2s.4-a' })).toEqual({ t: 'in', g, n: 0, k: 2, d: '0-2s.4-a', end: false });
    expect(parseData({ v: 1, t: 'in', g, n: 5, k: 0, d: '', end: 1 })).toEqual({ t: 'in', g, n: 5, k: 0, d: '', end: true });
    expect(parseData({ v: 1, t: 'skip', g, n: 4 })).toEqual({ t: 'skip', g, n: 4 });
  });

  it('refuses whatever is not exactly a message', () => {
    const bad = [
      null,
      [],
      { v: 2, t: 'join', g, p: 1 },
      { v: 1, t: 'join', g: 'short', p: 1 },
      { v: 1, t: 'join', g: 'ABCDEFGHIJ12', p: 1 },
      { v: 1, t: 'open', g, seats: 1, p: 1 },
      { v: 1, t: 'open', g, seats: 5, p: 1 },
      { v: 1, t: 'open', g, seats: 2, p: '1' },
      { v: 1, t: 'open', g, seats: 2, p: 1, r: 3 },
      { v: 1, t: 'in', g, n: -1, k: 0, d: '' },
      { v: 1, t: 'in', g, n: 0, k: 0.5, d: '' },
      { v: 1, t: 'in', g, n: 0, k: 0, d: 'ABC' },
      { v: 1, t: 'in', g, n: 0, k: 0, d: '<script>' },
      { v: 1, t: 'in', g, n: 0, k: 0, d: '', end: true },
      { v: 1, t: 'in', g, n: 0, k: 0, d: 'x'.repeat(5000) },
      { v: 1, t: 'skip', g },
      { v: 1, t: 'move', g, n: 0 },
    ];
    for (const data of bad) expect(parseData(data)).toBeNull();
  });

  it('writes `end` only when it is true', () => {
    expect(encode({ t: 'in', g, n: 1, k: 0, d: '0', end: false })).toEqual({ v: 1, t: 'in', g, n: 1, k: 0, d: '0' });
    expect(encode({ t: 'in', g, n: 1, k: 0, d: '0', end: true })).toEqual({ v: 1, t: 'in', g, n: 1, k: 0, d: '0', end: 1 });
    expect(encode({ t: 'open', g, seats: 2, p: 3, r: 2 })).toEqual({ v: 1, t: 'open', g, seats: 2, p: 3, r: 2 });
  });

  it('makes game ids of twelve letters and digits', () => {
    expect(gameIdFrom(new Uint8Array([0, 1, 25, 26, 35, 36, 255, 7, 8, 9, 10, 11]))).toMatch(/^[a-z0-9]{12}$/);
  });

  it('reads a live message strictly', () => {
    expect(parseLive({ v: 1, t: 'live', g, n: 4, s: 120, d: '0-6' })).toEqual({ g, n: 4, s: 120, d: '0-6' });
    for (const bad of [
      { v: 1, t: 'live', g, n: 4, s: 120, d: '' },
      { v: 1, t: 'live', g, n: 4, s: -1, d: '0' },
      { v: 1, t: 'live', g, n: 4, s: 99_999, d: '0' },
      { v: 1, t: 'live', g: 'nope', n: 4, s: 0, d: '0' },
      { v: 1, t: 'live', g, n: 4, s: 0, d: 'ABC' },
      { v: 1, t: 'in', g, n: 4, k: 0, d: '0' },
      [],
    ]) {
      expect(parseLive(bad)).toBeNull();
    }
  });
});
