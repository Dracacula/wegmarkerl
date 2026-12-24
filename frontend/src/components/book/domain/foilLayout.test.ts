import { describe, expect, it } from 'vitest';
import { fitScale, splitLabel } from './foilLayout';

describe('splitLabel', () => {
  it('keeps one line as it is', () => {
    expect(splitLabel('Unlock on Atlas', 1)).toEqual(['Unlock on Atlas']);
  });

  it('breaks at the word gap that balances the two lines', () => {
    expect(splitLabel('Unlock on Atlas', 2)).toEqual(['Unlock', 'on Atlas']);
    expect(splitLabel('Im Atlas freischalten', 2)).toEqual(['Im Atlas', 'freischalten']);
  });

  it('a single word cannot be split', () => {
    expect(splitLabel('Freischalten', 2)).toEqual(['Freischalten']);
  });
});

describe('fitScale', () => {
  it('never enlarges text that fits', () => {
    expect(fitScale({ text: 'JAPAN', size: 13, spacing: 4, charEm: 0.6, maxWidth: 130 })).toBe(1);
  });

  it('shrinks text that is wider than its room, so the estimate lands inside it', () => {
    const arg = { text: 'UNITED ARAB EMIRATES', size: 13, spacing: 4, charEm: 0.6, maxWidth: 130 };
    const k = fitScale(arg);
    expect(k).toBeLessThan(1);
    expect(arg.text.length * (arg.size * k * arg.charEm + arg.spacing * k)).toBeLessThanOrEqual(130 + 0.01);
  });
});
