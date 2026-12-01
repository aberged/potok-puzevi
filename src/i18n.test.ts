import { describe, expect, it } from 'vitest';
import { keys, toCyrillic, translator } from './i18n';

describe('words', () => {
  it('has the same keys in Serbian and English', () => {
    expect([...keys.en].sort()).toEqual([...keys.sr].sort());
  });

  it('writes Cyrillic from the Latin, keeping placeholders', () => {
    expect(toCyrillic('Puževi')).toBe('Пужеви');
    expect(toCyrillic('Na potezu: {name}')).toBe('На потезу: {name}');
    expect(toCyrillic('Ljuljaška i njiva, džep')).toBe('Љуљашка и њива, џеп');
    expect(translator('sr-Cyrl')('weaponGrenade')).toBe('Граната');
  });

  it('fills placeholders', () => {
    expect(translator('sr')('statusTurnOf', { name: 'ana' })).toBe('Na potezu: ana');
    expect(translator('en')('statusSeats', { a: 2, b: 3 })).toBe('2 of 3 players');
  });
});
