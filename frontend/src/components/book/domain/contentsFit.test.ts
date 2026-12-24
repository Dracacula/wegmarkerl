import { describe, expect, it } from 'vitest';
import { contentsPageCount, foldHiddenRows, foldOutDays, listedPerPage, rowCapacity } from './contentsFit';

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

describe('contentsPageCount', () => {
  const plain = { hasDedication: false, anyHidden: false };
  const full = (pageIndex: number) => rowCapacity({ pageIndex, hasDedication: true });

  it('the archive link takes a row behind the last chapter and gets a page of its own only when that page is full', () => {
    const paging = { hasDedication: true, anyHidden: false };
    const first = listedPerPage(0, paging);
    expect(first).toBe(full(0));
    expect(contentsPageCount(first - 1, { ...paging, archiveLink: true })).toBe(1);
    expect(contentsPageCount(first, paging)).toBe(1);
    expect(contentsPageCount(first, { ...paging, archiveLink: true })).toBe(2);
  });

  it('leaves room for hidden chapters beside the link', () => {
    const paging = { hasDedication: true, anyHidden: true };
    const first = listedPerPage(0, paging);
    expect(contentsPageCount(first - 1, { ...paging, archiveLink: true })).toBe(1);
    expect(contentsPageCount(first, { ...paging, archiveLink: true })).toBe(2);
  });

  it('an empty contents page holds the link', () => expect(contentsPageCount(0, { ...plain, archiveLink: true })).toBe(1));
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

  it('a chapter with no days stays empty', () => {
    expect(foldOutDays({ ...base, days: [0, 4] })[0]).toEqual({ shown: 0, more: 0 });
  });
});
