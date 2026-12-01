// Values for the tests, as Potok would give them.

import type { Entry, Msg, RulesVersion } from './protocol';

export const ANA = { id: 10, name: 'ana' };
export const MARKO = { id: 11, name: 'marko' };
export const JELENA = { id: 12, name: 'jelena' };
export const PETAR = { id: 13, name: 'petar' };

export const G = 'testgame0001';

type Who = { id: number; name: string };

/** A message without its game (`end` defaults to false, and an open's rules to 1). */
type Draft = DistributiveOmit<Msg, 'g' | 'end' | 'r'> & { g?: string; end?: boolean; r?: RulesVersion };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Builds entries with rising ids and, unless told otherwise, times a second apart. */
export function script() {
  let id = 100;
  let at = Date.UTC(2026, 11, 1, 12, 0, 0);
  const entries: Entry[] = [];
  const add = (who: Who, msg: Draft, options: { after?: number; live?: boolean } = {}) => {
    at += options.after ?? 1_000;
    const entry: Entry = { id: id++, by: who.id, name: who.name, at: options.live ? null : at, msg: { g: G, ...(msg.t === 'in' ? { end: false } : msg.t === 'open' ? { r: 1 } : {}), ...msg } as Msg };
    entries.push(entry);
    return entry;
  };
  return { entries, add, now: () => at };
}
