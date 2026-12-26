import { describe, expect, it } from 'vitest';
import { fitLines, fitRows, leftBelow } from './fit';

const rows = (count: number, height = 20, gap = 5) => Array.from({ length: count }, (_, i) => (i + 1) * height + i * gap);
const fit = (count: number, room: number, extra: Partial<Parameters<typeof fitRows>[0]> = {}) => fitRows({ bottoms: rows(count), total: count, gap: 5, pad: 0, more: 15, room, ...extra });

describe('rows in a box', () => {
  it('need nothing when all of them fit', () => {
    expect(fit(4, 95)).toBeNull();
    expect(fit(0, 95)).toBeNull();
  });

  it('are shown whole only, and leave room for the line that counts the rest', () => {
    expect(fit(5, 95)).toMatchObject({ shown: 3, total: 5, clip: 70, zone: 20 });
    expect(fit(5, 88)).toMatchObject({ shown: 2, clip: 45 });
  });

  it('never let the counting line pass the bottom, whatever the room', () => {
    for (let room = 15; room < 600; room += 1) {
      const result = fit(20, room, { pad: 2 });
      if (result) expect(result.clip + result.zone).toBeLessThanOrEqual(room + 1);
      else expect(rows(20).at(-1)! + 2).toBeLessThanOrEqual(room + 1);
    }
  });

  it('give way to the counting line when not one row fits', () => {
    expect(fit(5, 20)).toMatchObject({ shown: 0, clip: 0, zone: 15 });
  });

  it('count the ones that were never drawn', () => {
    const result = fit(6, 1000, { total: 420 })!;
    expect(result.shown).toBe(6);
    expect(leftBelow(result, 0)).toBe(414);
  });
});

describe('what is left while scrolling', () => {
  const result = fit(5, 95)!;

  it('starts with all that is not shown and counts whole rows down', () => {
    expect(leftBelow(result, 0)).toBe(2);
    expect(leftBelow(result, 23)).toBe(2);
    expect(leftBelow(result, 25)).toBe(1);
    expect(leftBelow(result, 50)).toBe(0);
  });
});

describe('lines of a text', () => {
  const lines = (total: number, fitting: number, blank = false) => fitLines({ total, fitting, line: 24, more: true, isBlank: () => blank });

  it('need nothing when all of them fit', () => {
    expect(lines(3, 3)).toBeNull();
  });

  it('give their last one to the count', () => {
    expect(lines(10, 4)).toMatchObject({ shown: 3, total: 10, clip: 72, zone: 24 });
  });

  it('do not end on an empty line', () => {
    expect(lines(10, 4, true)).toMatchObject({ shown: 2, clip: 48 });
  });

  it('keep the one line there is room for instead of the count', () => {
    expect(lines(10, 1)).toMatchObject({ shown: 1, zone: 0 });
  });

  it('show nothing without room for a line', () => {
    expect(lines(10, 0)).toMatchObject({ shown: 0, clip: 0, zone: 0 });
  });

  it('use every line where nothing is counted', () => {
    expect(fitLines({ total: 10, fitting: 4, line: 24, more: false, isBlank: () => true })).toMatchObject({ shown: 4, zone: 0 });
  });
});
