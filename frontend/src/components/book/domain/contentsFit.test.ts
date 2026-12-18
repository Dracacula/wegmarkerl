import { describe, expect, it } from 'vitest';
import { foldHiddenRows, rowCapacity } from './contentsFit';

const row = (id: string, hidden = false) => ({ id, hidden });

describe('foldHiddenRows', () => {
  it('keeps everything while the page holds it', () => {
    const rows = [row('a'), row('b', true)];
    expect(foldHiddenRows(rows, 5)).toEqual({ rows, folded: [] });
  });

  it('never drops a listed chapter and folds the last hidden ones into a row that takes one slot', () => {
    const rows = [row('a'), row('h1', true), row('b'), row('h2', true), row('h3', true)];
    const { rows: kept, folded } = foldHiddenRows(rows, 4);
    expect(kept.map((r) => r.id)).toEqual(['a', 'h1', 'b']);
    expect(folded.map((r) => r.id)).toEqual(['h2', 'h3']);
    expect(kept.length + 1).toBeLessThanOrEqual(4);
  });

  it('a page full of listed chapters folds every hidden one', () => {
    const rows = [row('a'), row('b'), row('h', true)];
    expect(foldHiddenRows(rows, 2)).toEqual({ rows: [row('a'), row('b')], folded: [row('h', true)] });
  });
});

describe('rowCapacity', () => {
  it('the first page holds fewer rows than a continuation, and a dedication takes some more', () => {
    expect(rowCapacity({ pageIndex: 0, hasDedication: false })).toBeLessThan(rowCapacity({ pageIndex: 1, hasDedication: false }));
    expect(rowCapacity({ pageIndex: 0, hasDedication: true })).toBeLessThan(rowCapacity({ pageIndex: 0, hasDedication: false }));
  });
});
