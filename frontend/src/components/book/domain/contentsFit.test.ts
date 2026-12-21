import { describe, expect, it } from 'vitest';
import { foldHiddenRows, foldOutDays, foldOutFit, rowCapacity } from './contentsFit';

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

describe('foldOutDays', () => {
  const base = { pageIndex: 0, chapterRows: 3, hasDedication: false };

  it('gives each chapter its days in order from the room the earlier ones left', () => {
    const [first, second] = foldOutDays({ ...base, days: [2, 2] });
    expect(first).toEqual({ shown: 2, more: 0 });
    expect(second).toEqual({ shown: 2, more: 0 });
  });

  it('a chapter whose days do not fit shows what fits and "+N more", and later chapters get what is left', () => {
    const room = foldOutFit({ ...base, days: 0 });
    expect(room).toEqual({ shown: 0, more: 0 });
    const out = foldOutDays({ ...base, days: [60, 2] });
    expect(out[0].more).toBeGreaterThan(0);
    expect(out[0].shown + out[0].more).toBe(60);
    expect(out[1]).toEqual({ shown: 0, more: 0 });
  });

  it('a per-chapter cap leaves room for the next chapter', () => {
    const out = foldOutDays({ ...base, days: [10, 10], perChapter: 3 });
    expect(out[0]).toEqual({ shown: 3, more: 7 });
    expect(out[1]).toEqual({ shown: 3, more: 7 });
  });

  it('matches foldOutFit for one chapter', () => {
    expect(foldOutDays({ ...base, days: [30] })[0]).toEqual(foldOutFit({ ...base, days: 30 }));
  });

  it('a chapter with no days stays empty', () => {
    expect(foldOutDays({ ...base, days: [0, 4] })[0]).toEqual({ shown: 0, more: 0 });
  });
});
