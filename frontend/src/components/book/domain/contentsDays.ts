import { CONTENTS_AUTO_DAYS_MAX_CHAPTERS } from '../config/contentsDesigns';
import type { JournalBookContents } from './bookDocument';

export type ContentsDays = 'none' | 'current' | 'all';

export function resolveContentsDays(days: JournalBookContents['days'], listedChapters: number): ContentsDays {
  if (days) return days;
  return listedChapters > CONTENTS_AUTO_DAYS_MAX_CHAPTERS ? 'none' : 'current';
}

export type DayRangeSummary = { kind: 'count'; count: number } | { kind: 'range'; from: number; to: number; more: number };

export function dayRangeSummary({ total, shownNumbers }: { total: number; shownNumbers: readonly (number | null)[] }): DayRangeSummary {
  const numbers = shownNumbers.filter((n): n is number => n !== null);
  if (numbers.length === 0) return { kind: 'count', count: total };
  return { kind: 'range', from: Math.min(...numbers), to: Math.max(...numbers), more: Math.max(0, total - shownNumbers.length) };
}
