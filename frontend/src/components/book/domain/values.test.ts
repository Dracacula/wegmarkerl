import { describe, expect, it } from 'vitest';
import { clamp, cleanText, isRecord, oneOf, topZ } from './values';

describe('book value primitives', () => {
  it('clamps into the range and prefers the minimum of an empty range', () => {
    expect([clamp(-1, 0, 5), clamp(3, 0, 5), clamp(9, 0, 5), clamp(3, 6, 4)]).toEqual([0, 3, 5, 6]);
  });

  it('accepts only plain objects as records', () => {
    expect([isRecord({}), isRecord([]), isRecord(null), isRecord('a')]).toEqual([true, false, false, false]);
  });

  it('strips NUL before cutting text and rejects non-strings', () => {
    expect(cleanText('a\0bcd', 3)).toBe('abc');
    expect(cleanText(5, 3)).toBeUndefined();
  });

  it('keeps a listed option and falls back otherwise', () => {
    expect(oneOf('b', ['a', 'b'], 'a')).toBe('b');
    expect(oneOf('toString', ['a'], undefined)).toBeUndefined();
  });

  it('finds the top z-index, zero for an empty page', () => {
    expect(topZ([])).toBe(0);
    expect(topZ([{ zIndex: 2 }, { zIndex: 7 }, { zIndex: 3 }])).toBe(7);
  });
});
