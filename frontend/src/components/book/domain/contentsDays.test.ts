import { describe, expect, it } from 'vitest';
import { CONTENTS_AUTO_DAYS_MAX_CHAPTERS } from '../config/contentsDesigns';
import { dayRangeSummary, resolveContentsDays } from './contentsDays';

describe('resolveContentsDays', () => {
  it('keeps an explicit choice whatever the book holds', () => {
    expect(resolveContentsDays('all', 20)).toBe('all');
    expect(resolveContentsDays('none', 1)).toBe('none');
    expect(resolveContentsDays('current', 20)).toBe('current');
  });

  it('auto lists the current chapter up to six chapters and nothing beyond', () => {
    expect(CONTENTS_AUTO_DAYS_MAX_CHAPTERS).toBe(6);
    expect(resolveContentsDays(undefined, 0)).toBe('current');
    expect(resolveContentsDays(null, 6)).toBe('current');
    expect(resolveContentsDays(undefined, 7)).toBe('none');
  });
});

describe('dayRangeSummary', () => {
  it('counts the days of a chapter whose days are not listed', () => {
    expect(dayRangeSummary({ total: 6, shownNumbers: [] })).toEqual({ kind: 'count', count: 6 });
  });

  it('names the listed range and what is left out', () => {
    expect(dayRangeSummary({ total: 7, shownNumbers: [1, 2, 3] })).toEqual({ kind: 'range', from: 1, to: 3, more: 4 });
  });

  it('a range that lists every day has nothing more', () => {
    expect(dayRangeSummary({ total: 3, shownNumbers: [1, 2, 3] })).toEqual({ kind: 'range', from: 1, to: 3, more: 0 });
  });

  it('one listed day is a single day, and unnumbered days fall back to the count', () => {
    expect(dayRangeSummary({ total: 1, shownNumbers: [4] })).toEqual({ kind: 'range', from: 4, to: 4, more: 0 });
    expect(dayRangeSummary({ total: 5, shownNumbers: [null, null] })).toEqual({ kind: 'count', count: 5 });
  });
});
