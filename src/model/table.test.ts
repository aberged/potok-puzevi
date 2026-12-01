import { describe, expect, it } from 'vitest';
import { FIRST_TURN_EXTRA_MS, foldGame, GRACE_MS, IDLE_MS, newSimCache, OUT_AFTER_SKIPS, skipDeadline, TURN_MS, type Game } from './table';
import { ANA, JELENA, MARKO, PETAR, script } from './test-helpers';

const WHO = [ANA, MARKO, JELENA, PETAR];
const who = (id: number) => WHO.find((w) => w.id === id)!;
const active = (game: Game) => who(game.players[game.turn!.team].id);
const waiting = (game: Game) => who(game.players.find((_, seat) => seat !== game.turn!.team)!.id);

/** A game of two, started. */
function twoPlayers() {
  const s = script();
  s.add(ANA, { t: 'open', seats: 2, p: ANA.id });
  s.add(MARKO, { t: 'join', p: MARKO.id });
  return s;
}

describe('the table', () => {
  it('starts when every seat is taken', () => {
    const s = script();
    s.add(ANA, { t: 'open', seats: 3, p: ANA.id });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    let game = foldGame(s.entries)!;
    expect(game.phase).toBe('open');
    expect(game.players.map((p) => p.id)).toEqual([ANA.id, MARKO.id]);
    expect(game.rejected.map((r) => r.why)).toEqual(['seated']);

    s.add(JELENA, { t: 'join', p: JELENA.id });
    s.add(PETAR, { t: 'join', p: PETAR.id });
    game = foldGame(s.entries)!;
    expect(game.phase).toBe('playing');
    expect(game.players.length).toBe(3);
    expect(game.teams.length).toBe(3);
    expect(game.turn?.n).toBe(0);
    expect(game.rejected.at(-1)?.why).toBe('spectator');
  });

  it('lets players leave before the start, and the creator start early', () => {
    const s = script();
    s.add(ANA, { t: 'open', seats: 4, p: ANA.id });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    s.add(MARKO, { t: 'leave' });
    s.add(ANA, { t: 'leave' });
    s.add(ANA, { t: 'start' });
    s.add(JELENA, { t: 'join', p: JELENA.id });
    s.add(JELENA, { t: 'start' });
    s.add(ANA, { t: 'start' });
    const game = foldGame(s.entries)!;
    expect(game.phase).toBe('playing');
    expect(game.players.map((p) => p.id)).toEqual([ANA.id, JELENA.id]);
    expect(game.rejected.map((r) => r.why)).toEqual(['cannot leave', 'alone', 'not the creator']);
  });

  it('closes only for its creator, and only before the start', () => {
    const s = script();
    s.add(ANA, { t: 'open', seats: 2, p: ANA.id });
    s.add(MARKO, { t: 'cancel' });
    s.add(ANA, { t: 'cancel' });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    const game = foldGame(s.entries)!;
    expect(game.phase).toBe('cancelled');
    expect(game.rejected.map((r) => r.why)).toEqual(['not the creator', 'cancelled']);
  });

  it('needs the open of its author', () => {
    const s = script();
    s.add(MARKO, { t: 'open', seats: 2, p: ANA.id });
    expect(foldGame(s.entries)).toBeNull();
  });
});

describe('turns', () => {
  it('put the pieces of a turn in order and close it with `end`', () => {
    const s = twoPlayers();
    let game = foldGame(s.entries)!;
    const first = active(game);
    s.add(first, { t: 'in', n: 0, k: 1, d: 'w4.32', end: true });
    game = foldGame(s.entries)!;
    expect(game.turn?.n).toBe(0);
    expect(game.turn?.pieces).toEqual([]);

    s.add(first, { t: 'in', n: 0, k: 0, d: '0-a' });
    game = foldGame(s.entries)!;
    expect(game.turn?.n).toBe(1);
    expect(game.done[0]).toMatchObject({ n: 0, cause: 'end', record: { pieces: ['0-a', 'w4.32'], out: [] } });
    expect(active(game)).not.toBe(first);

    s.add(first, { t: 'in', n: 0, k: 0, d: '0-a' });
    expect(foldGame(s.entries)!.rejected.at(-1)?.why).toBe('not your turn');
  });

  it('take pieces only from the player whose team is up, once each', () => {
    const s = twoPlayers();
    const game0 = foldGame(s.entries)!;
    const me = active(game0);
    s.add(waiting(game0), { t: 'in', n: 0, k: 0, d: '0' });
    s.add(JELENA, { t: 'in', n: 0, k: 0, d: '0' });
    s.add(me, { t: 'in', n: 1, k: 0, d: '0' });
    s.add(me, { t: 'in', n: 0, k: 0, d: '64' });
    s.add(me, { t: 'in', n: 0, k: 0, d: '0-5' });
    s.add(me, { t: 'in', n: 0, k: 0, d: '0-6' });
    const game = foldGame(s.entries)!;
    expect(game.rejected.map((r) => r.why)).toEqual(['not your turn', 'spectator', 'turn', 'input', 'piece twice']);
    expect(game.turn?.pieces).toEqual(['0-5']);
  });

  it('may be skipped by another player once the time is up', () => {
    const s = twoPlayers();
    const game0 = foldGame(s.entries)!;
    const late = active(game0);
    const other = waiting(game0);
    const deadline = FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS;

    s.add(late, { t: 'in', n: 0, k: 0, d: '2-1e' }, { after: 10_000 });
    s.add(other, { t: 'skip', n: 0 }, { after: deadline - 20_000 });
    s.add(late, { t: 'skip', n: 0 }, { after: 20_000 });
    s.add(other, { t: 'skip', n: 0 });
    let game = foldGame(s.entries)!;
    expect(game.rejected.map((r) => r.why)).toEqual(['too early', 'own turn']);
    expect(game.turn?.n).toBe(1);
    // The pieces that came before the skip are played.
    expect(game.done[0]).toMatchObject({ cause: 'skip', record: { pieces: ['2-1e'], out: [] } });
    expect(game.skips[game.done[0].team]).toBe(1);

    // The other one plays; the late one is skipped again and leaves.
    s.add(other, { t: 'in', n: 1, k: 0, d: 'w4.32', end: true });
    game = foldGame(s.entries)!;
    const wait = game.turn!.waitMs;
    s.add(other, { t: 'skip', n: 2 }, { after: wait + TURN_MS + GRACE_MS + 1 });
    game = foldGame(s.entries)!;
    expect(OUT_AFTER_SKIPS).toBe(2);
    expect(game.phase).toBe('over');
    expect(game.result).toEqual({ winner: game.players.findIndex((p) => p.id === other.id), reason: 'left' });
  });

  it('asks for the times of a skip that came live', () => {
    const s = twoPlayers();
    const game0 = foldGame(s.entries)!;
    s.add(waiting(game0), { t: 'skip', n: 0 }, { after: 200_000, live: true });
    const game = foldGame(s.entries)!;
    expect(game.needsTimes).toBe(true);
    expect(game.turn?.n).toBe(0);
  });
});

describe('rules 2: a player who sends nothing', () => {
  /** A game of two by rules `r`, started. */
  function started(r: 1 | 2) {
    const s = script();
    s.add(ANA, { t: 'open', seats: 2, p: ANA.id, r });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    return s;
  }

  it('may be skipped 20 s after their last piece', () => {
    const s = started(2);
    const game0 = foldGame(s.entries)!;
    expect(game0.rules).toBe(2);
    const up = active(game0);
    const other = waiting(game0);

    s.add(up, { t: 'in', n: 0, k: 0, d: '0-50' }, { after: 20_000 });
    s.add(other, { t: 'skip', n: 0 }, { after: IDLE_MS - 1_000 });
    let game = foldGame(s.entries)!;
    expect(game.rejected.at(-1)?.why).toBe('too early');
    expect(game.turn!.activity?.at).not.toBeNull();

    s.add(other, { t: 'skip', n: 0 }, { after: 2_000 });
    game = foldGame(s.entries)!;
    expect(game.done[0]).toMatchObject({ cause: 'skip', record: { pieces: ['0-50'] } });
  });

  it('may be skipped 20 s after the turn could start, without any piece', () => {
    const s = started(2);
    const game0 = foldGame(s.entries)!;
    s.add(waiting(game0), { t: 'skip', n: 0 }, { after: FIRST_TURN_EXTRA_MS + IDLE_MS + 1 });
    expect(foldGame(s.entries)!.done[0]?.cause).toBe('skip');
    expect(skipDeadline(game0, game0.turn!)).toBe(game0.turn!.startAt! + FIRST_TURN_EXTRA_MS + IDLE_MS);
  });

  it('waits for the whole turn at a table of rules 1', () => {
    const s = started(1);
    const game0 = foldGame(s.entries)!;
    expect(game0.rules).toBe(1);
    s.add(waiting(game0), { t: 'skip', n: 0 }, { after: FIRST_TURN_EXTRA_MS + IDLE_MS + 1 });
    const game = foldGame(s.entries)!;
    expect(game.rejected.at(-1)?.why).toBe('too early');
    expect(skipDeadline(game, game.turn!)).toBe(game.turn!.startAt! + FIRST_TURN_EXTRA_MS + TURN_MS + GRACE_MS);
  });

  it('asks for the time of a piece that came live', () => {
    const s = started(2);
    const game0 = foldGame(s.entries)!;
    s.add(active(game0), { t: 'in', n: 0, k: 0, d: '0-50' }, { live: true });
    s.add(waiting(game0), { t: 'skip', n: 0 }, { after: 25_000 });
    const game = foldGame(s.entries)!;
    expect(game.needsTimes).toBe(true);
    expect(game.turn?.n).toBe(0);
  });
});

describe('leaving', () => {
  it('takes effect when the turn in play ends', () => {
    const s = script();
    s.add(ANA, { t: 'open', seats: 3, p: ANA.id });
    s.add(MARKO, { t: 'join', p: MARKO.id });
    s.add(JELENA, { t: 'join', p: JELENA.id });
    let game = foldGame(s.entries)!;
    const up = active(game);
    const quitter = who(game.players.find((p) => p.id !== up.id)!.id);
    const quitterSeat = game.players.findIndex((p) => p.id === quitter.id);

    s.add(quitter, { t: 'resign' });
    s.add(quitter, { t: 'resign' });
    game = foldGame(s.entries)!;
    expect(game.turn?.n).toBe(0);
    expect(game.teams[quitterSeat].out).toBe(false);
    expect(game.rejected.at(-1)?.why).toBe('out');

    s.add(up, { t: 'in', n: 0, k: 0, d: 'w4.32', end: true });
    game = foldGame(s.entries)!;
    expect(game.done[0].record.out).toEqual([quitterSeat]);
    expect(game.teams[quitterSeat]).toMatchObject({ out: true, alive: false, snails: 0 });
    expect(game.phase).toBe('playing');
    expect(game.turn!.team).not.toBe(quitterSeat);
  });

  it('ends a game of two at once', () => {
    const s = twoPlayers();
    let game = foldGame(s.entries)!;
    const quitter = waiting(game);
    s.add(quitter, { t: 'resign' });
    game = foldGame(s.entries)!;
    expect(game.phase).toBe('over');
    const winner = game.players.findIndex((p) => p.id !== quitter.id);
    expect(game.result).toEqual({ winner, reason: 'left' });
    s.add(quitter, { t: 'in', n: 1, k: 0, d: '0', end: true });
    expect(foldGame(s.entries)!.rejected.at(-1)?.why).toBe('over');
  });
});

describe('the cache', () => {
  it('gives the same game as a fold without it, in any order of arrival', () => {
    const s = twoPlayers();
    for (let n = 0; n < 6; n++) {
      const game = foldGame(s.entries)!;
      if (game.phase !== 'playing') break;
      const d = n % 2 ? '0-1e.4-a.32-1e.0-50' : '2-1e.16.0-20.w1.f2.32-10.0-50';
      const tokens = d.split('.');
      s.add(active(game), { t: 'in', n, k: 0, d: tokens.slice(0, 2).join('.') });
      s.add(active(game), { t: 'in', n, k: 1, d: tokens.slice(2).join('.'), end: true });
    }
    const cache = newSimCache();
    const shuffled = [...s.entries].reverse();
    const steps = s.entries.map((_, i) => foldGame(shuffled.slice(0, i + 1), cache));
    const cold = foldGame(s.entries)!;
    const warm = steps.at(-1)!;
    expect(warm.sig).toBe(cold.sig);
    expect(warm.teams).toEqual(cold.teams);
    expect(warm.done.map((t) => t.endSig)).toEqual(cold.done.map((t) => t.endSig));
    expect(cold.done.length).toBeGreaterThan(3);
  });
});
