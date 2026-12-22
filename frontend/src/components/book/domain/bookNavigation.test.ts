import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from './bookDocument';
import {
  buildTabItems,
  canStep,
  chapterOpenerIndex,
  normalizeIndex,
  pageLabel,
  stackSteps,
  stepIndex,
  todayLeafIndex,
  chapterStrip,
  daysUntilStart,
  goToTodayIndex,
  visibleTabs,
} from './bookNavigation';
import type { BookLeaf } from './bookSequence';

function leaf(key: string, kind: BookLeaf['kind'], number: number | null, tripId?: string): BookLeaf {
  return { key, kind, number, tripId, upcoming: false };
}

// 0 cover, 1 inside, 2 contents | 3 padding, 4 A opener, 5 A day | 6 padding, 7 B opener
const SEQ: BookLeaf[] = [
  leaf('cover', 'cover', null),
  leaf('inside', 'inside-cover', null),
  leaf('c0', 'contents', 1),
  leaf('pad-a', 'padding', 2),
  leaf('a:op', 'opener', 3, 'A'),
  leaf('a:d0', 'day', 4, 'A'),
  leaf('pad-b', 'padding', 5),
  leaf('b:op', 'opener', 6, 'B'),
];

const trip = (tripId: string, days: Array<[string, string | null]> = []) =>
  ({ tripId, title: `Trip ${tripId}`, days: days.map(([dayId, date]) => ({ dayId, date })) }) as unknown as JournalTripDto;

describe('book navigation', () => {
  it('names a spread by its left leaf and keeps the cover alone', () => {
    expect(normalizeIndex(0, 'spread', SEQ.length)).toBe(0);
    expect(normalizeIndex(2, 'spread', SEQ.length)).toBe(1);
    expect(normalizeIndex(4, 'spread', SEQ.length)).toBe(3);
    expect(normalizeIndex(4, 'single', SEQ.length)).toBe(4);
    expect(normalizeIndex(99, 'single', SEQ.length)).toBe(SEQ.length - 1);
  });

  it('steps a spread by two leaves, the cover by one, a phone by one page', () => {
    expect(stepIndex(0, 1, 'spread', SEQ.length)).toBe(1);
    expect(stepIndex(1, 1, 'spread', SEQ.length)).toBe(3);
    expect(stepIndex(3, -1, 'spread', SEQ.length)).toBe(1);
    expect(stepIndex(1, -1, 'spread', SEQ.length)).toBe(0);
    expect(stepIndex(4, 1, 'single', SEQ.length)).toBe(5);
  });

  it('stops at both ends', () => {
    expect(canStep(0, -1, 'spread', SEQ.length)).toBe(false);
    expect(canStep(0, 1, 'spread', SEQ.length)).toBe(true);
    expect(canStep(SEQ.length - 1, 1, 'single', SEQ.length)).toBe(false);
    expect(canStep(7, 1, 'spread', SEQ.length)).toBe(false);
    expect(canStep(5, 1, 'spread', SEQ.length)).toBe(true);
  });

  it('finds a chapter opener and skips padding', () => {
    expect(chapterOpenerIndex(SEQ, 'B')).toBe(7);
    expect(chapterOpenerIndex(SEQ, 'missing')).toBe(-1);
  });

  it('finds the day page of the server date and nothing when no day matches or the date is unknown', () => {
    const trips = [trip('A', [['d0', '2026-06-14']]), trip('B')];
    const dayIdOf = (l: BookLeaf) => (l.key === 'a:d0' ? 'd0' : undefined);
    expect(todayLeafIndex(SEQ, trips, dayIdOf, '2026-06-14')).toBe(5);
    expect(todayLeafIndex(SEQ, trips, dayIdOf, '2026-06-15')).toBe(-1);
    expect(todayLeafIndex(SEQ, trips, dayIdOf, '')).toBe(-1);
  });

  it('lists a chapter as its opener, then its pages, each with its page number', () => {
    const seq = [
      leaf('a:op', 'opener', 3, 'A'),
      { ...leaf('a:d0', 'day', 4, 'A') },
      leaf('a:c', 'custom', 5, 'A'),
      { ...leaf('a:d1', 'day', 6, 'A'), upcoming: true },
      leaf('b:op', 'opener', 7, 'B'),
    ];
    const numbers: Record<string, number | null> = { 'a:d0': 1, 'a:d1': null };
    const items = chapterStrip(seq, 'A', (l) => numbers[l.key] ?? null);
    expect(items.map((i) => [i.kind, i.dayNumber, i.page, i.upcoming])).toEqual([
      ['opener', null, 3, false],
      ['day', 1, 4, false],
      ['custom', null, 5, false],
      ['day', null, 6, true],
    ]);
  });

  it('goes to the last day page that is not upcoming when no day is today', () => {
    const trips = [trip('A', [['d0', '2026-06-14']]), trip('B')];
    const dayIdOf = (l: BookLeaf) => (l.key === 'a:d0' ? 'd0' : undefined);
    expect(goToTodayIndex(SEQ, trips, dayIdOf, '2026-06-14')).toBe(5);
    expect(goToTodayIndex(SEQ, trips, dayIdOf, '2026-06-20')).toBe(5);
    const upcoming = SEQ.map((l) => (l.key === 'a:d0' ? { ...l, upcoming: true } : l));
    expect(goToTodayIndex(upcoming, trips, dayIdOf, '2026-06-10')).toBe(5);
    expect(goToTodayIndex(SEQ.filter((l) => l.kind !== 'day'), trips, dayIdOf, '2026-06-10')).toBe(-1);
    expect(goToTodayIndex(SEQ, trips, dayIdOf, '')).toBe(-1);
  });

  it('counts the days until a chapter starts and nothing once it has', () => {
    const upcoming = trip('A', [['d1', '2026-07-01'], ['d0', '2026-06-27'], ['dx', null]]);
    expect(daysUntilStart(upcoming, '2026-06-15')).toBe(12);
    expect(daysUntilStart(upcoming, '2026-06-27')).toBeNull();
    expect(daysUntilStart(upcoming, '2026-07-02')).toBeNull();
    expect(daysUntilStart(trip('B'), '2026-06-15')).toBeNull();
    expect(daysUntilStart(upcoming, '')).toBeNull();
  });

  it('labels the cover, the inside cover and numbered pages', () => {
    expect(pageLabel(SEQ, 0, 'spread').kind).toBe('cover');
    expect(pageLabel(SEQ, 1, 'single').kind).toBe('insideCover');
    expect(pageLabel(SEQ, 3, 'spread')).toEqual({ kind: 'pages', numbers: [2, 3] });
    expect(pageLabel(SEQ, 4, 'single')).toEqual({ kind: 'page', numbers: [3] });
  });

  it('draws the thicker stack on the side with more leaves', () => {
    expect(stackSteps(0, 0)).toEqual({ left: 0, right: 0 });
    expect(stackSteps(0, 40)).toEqual({ left: 0, right: 8 });
    const mid = stackSteps(10, 30);
    expect(mid.right).toBeGreaterThan(mid.left);
    expect(stackSteps(1, 200).left).toBe(1);
  });

  it('keeps Contents and a window around the open chapter when there are many tabs', () => {
    const trips = Array.from({ length: 12 }, (_, i) => trip(`T${i}`));
    const items = buildTabItems(trips, defaultBookDocument(), 'Contents', 'T7', false);
    const { shown, hidden } = visibleTabs(items);
    expect(shown[0].kind).toBe('contents');
    expect(shown.some((item) => item.tripId === 'T7')).toBe(true);
    expect(hidden).toBe(items.length - shown.length);
  });

  it('leaves out chapters hidden from the contents', () => {
    const book = defaultBookDocument();
    book.contents.chapters.A = { hidden: true };
    const items = buildTabItems([trip('A'), trip('B')], book, 'Contents', undefined, true);
    expect(items.map((item) => item.key)).toEqual(['contents', 'B']);
  });
});
