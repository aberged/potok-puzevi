import { describe, expect, it } from 'vitest';
import { expand, TickLog } from './ticklog';

describe('the ticks of a turn', () => {
  it('puts each choice on the tick after it', () => {
    const { entries, carry } = expand([{ k: 'tick', mask: 0, n: 2 }, { k: 'weapon', id: 1 }, { k: 'tick', mask: 32, n: 2 }, { k: 'fuse', s: 2 }]);
    expect(entries).toEqual([
      { choices: [], mask: 0 },
      { choices: [], mask: 0 },
      { choices: [{ k: 'weapon', id: 1 }], mask: 32 },
      { choices: [], mask: 32 },
    ]);
    expect(carry).toEqual([{ k: 'fuse', s: 2 }]);
  });

  it('plays live ticks ahead of the pieces, and stops at a gap', () => {
    const log = new TickLog();
    log.addLive(0, '0-6');
    log.addLive(12, '4-6');
    expect(log.ahead(0)).toBe(6);
    expect(log.get(6)).toBeUndefined();

    // The piece fills the gap, and agrees with what came live.
    expect(log.addPieces(['0-c'], 6)).toBe(false);
    expect(log.storedEnd).toBe(12);
    expect(log.ahead(0)).toBe(18);
  });

  it('lets a piece win over a live tick, and says so when that tick was played', () => {
    const log = new TickLog();
    log.addLive(0, '2-4');
    expect(log.addPieces(['2-2.1-2'], 4)).toBe(true);
    expect(log.get(3)?.mask).toBe(1);

    const later = new TickLog();
    later.addLive(0, '2-4');
    // Not played yet: no need to play again.
    expect(later.addPieces(['2-2.1-2'], 2)).toBe(false);
    // A live message never changes a stored tick.
    later.addLive(0, '8-4');
    expect(later.get(0)?.mask).toBe(2);
  });

  it('carries a choice at the end of a piece over to the next one', () => {
    const log = new TickLog();
    // The pieces of the turn so far, every time: only the new ones are taken in.
    log.addPieces(['0-2.w1'], 0);
    log.addPieces(['0-2.w1', '32'], 0);
    expect(log.get(2)).toEqual({ choices: [{ k: 'weapon', id: 1 }], mask: 32 });
  });

  it('says so when a live message changes a tick already played', () => {
    const log = new TickLog();
    log.addLive(0, '2-6');
    // The player reloaded at tick 3 and goes on from there otherwise.
    expect(log.addLive(3, '1-3', 6)).toBe(true);
    expect(log.get(4)?.mask).toBe(1);
    // Ticks not played yet change quietly.
    expect(log.addLive(3, '8-3', 3)).toBe(false);
  });
});
