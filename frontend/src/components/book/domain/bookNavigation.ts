import type { JournalTripDto } from '@/lib/types';
import { PAGE_STACK, TABS } from '../config/shell';
import type { JournalBookDocument } from './bookDocument';
import { resolveChapterTabs } from './chapterTabs';
import { spreadAt, type BookLeaf } from './bookSequence';
import type { BookMode } from './stageScale';

/** In a spread the view is named by its left leaf; the cover stands alone at 0. */
export function normalizeIndex(index: number, mode: BookMode, length: number): number {
  const last = Math.max(0, length - 1);
  const clamped = Math.min(Math.max(0, index), last);
  if (mode === 'single' || clamped <= 0) return clamped;
  return clamped % 2 === 1 ? clamped : clamped - 1;
}

export function stepIndex(index: number, direction: 1 | -1, mode: BookMode, length: number): number {
  const current = normalizeIndex(index, mode, length);
  if (mode === 'single') return normalizeIndex(current + direction, mode, length);
  if (direction === 1) return normalizeIndex(current === 0 ? 1 : current + 2, mode, length);
  return normalizeIndex(current - 2, mode, length);
}

export function canStep(index: number, direction: 1 | -1, mode: BookMode, length: number): boolean {
  const current = normalizeIndex(index, mode, length);
  return stepIndex(current, direction, mode, length) !== current;
}

/** The opener (or, for a chapter without pages, its single leaf) of a trip. */
export function chapterOpenerIndex(seq: readonly BookLeaf[], tripId: string): number {
  return seq.findIndex((leaf) => leaf.tripId === tripId && leaf.kind !== 'padding');
}

export function contentsIndex(seq: readonly BookLeaf[]): number {
  return seq.findIndex((leaf) => leaf.kind === 'contents');
}

/** The first day page whose date is the server's today. */
export function todayLeafIndex(
  seq: readonly BookLeaf[],
  trips: readonly JournalTripDto[],
  dayIdOf: (leaf: BookLeaf) => string | undefined,
  today: string
): number {
  if (!today) return -1;
  const dates = new Map<string, string | null>();
  for (const trip of trips) for (const day of trip.days ?? []) dates.set(day.dayId, day.date);
  return seq.findIndex((leaf) => {
    if (leaf.kind !== 'day') return false;
    const dayId = dayIdOf(leaf);
    return dayId !== undefined && dates.get(dayId) === today;
  });
}

/** Where the today ribbon leads: today's day page, else the last day page that is not upcoming, else the first day page; -1 without day pages. */
export function goToTodayIndex(
  seq: readonly BookLeaf[],
  trips: readonly JournalTripDto[],
  dayIdOf: (leaf: BookLeaf) => string | undefined,
  today: string
): number {
  const exact = todayLeafIndex(seq, trips, dayIdOf, today);
  if (exact >= 0 || !today) return exact;
  for (let index = seq.length - 1; index >= 0; index -= 1) {
    if (seq[index].kind === 'day' && !seq[index].upcoming) return index;
  }
  return seq.findIndex((leaf) => leaf.kind === 'day');
}

const DAY_MS = 86_400_000;

export function daysUntilStart(trip: JournalTripDto, today: string): number | null {
  const first = (trip.days ?? []).flatMap((day) => (day.date ? [day.date] : [])).sort()[0];
  if (!first || !today || first <= today) return null;
  return Math.round((Date.parse(first) - Date.parse(today)) / DAY_MS);
}

export interface PageLabel {
  kind: 'cover' | 'insideCover' | 'page' | 'pages';
  numbers: number[];
}

export function pageLabel(seq: readonly BookLeaf[], index: number, mode: BookMode): PageLabel {
  const { left, right } = spreadAt(seq, normalizeIndex(index, mode, seq.length), mode);
  const numbers = [left, right].flatMap((leaf) => (leaf?.number != null ? [leaf.number] : []));
  if (numbers.length === 2) return { kind: 'pages', numbers };
  if (numbers.length === 1) return { kind: 'page', numbers };
  return { kind: (left ?? right)?.kind === 'cover' ? 'cover' : 'insideCover', numbers };
}

export function totalPages(seq: readonly BookLeaf[]): number {
  return seq.reduce((max, leaf) => Math.max(max, leaf.number ?? 0), 0);
}

/** Stack steps on each side: thicker where more leaves lie. */
export function stackSteps(before: number, after: number): { left: number; right: number } {
  const total = before + after;
  if (total === 0) return { left: 0, right: 0 };
  const steps = (count: number) => (count === 0 ? 0 : Math.max(1, Math.round((PAGE_STACK.maxSteps * count) / total)));
  return { left: steps(before), right: steps(after) };
}

export interface TabItem {
  key: string;
  kind: 'contents' | 'chapter';
  tripId?: string;
  label: string;
  active: boolean;
  /** Chapters only: the resolved tab colour id and divider id. */
  colour?: string;
  divider?: string;
}

export function chapterTitle(trip: JournalTripDto, book: JournalBookDocument): string {
  return book.contents.chapters[trip.tripId]?.title?.trim() || trip.title;
}

export function buildTabItems(
  trips: readonly JournalTripDto[],
  book: JournalBookDocument,
  contentsLabel: string,
  activeTripId: string | undefined,
  contentsActive: boolean
): TabItem[] {
  const looks = resolveChapterTabs(book, trips.map((trip) => trip.tripId));
  const chapters = trips
    .filter((trip) => book.contents.chapters[trip.tripId]?.hidden !== true)
    .map(
      (trip): TabItem => ({
        key: trip.tripId,
        kind: 'chapter',
        tripId: trip.tripId,
        label: chapterTitle(trip, book),
        active: trip.tripId === activeTripId,
        ...looks.get(trip.tripId),
      })
    );
  return [{ key: 'contents', kind: 'contents', label: contentsLabel, active: contentsActive }, ...chapters];
}

/** Contents always stays; with many chapters the window around the open one remains. */
export function visibleTabs(items: readonly TabItem[]): { shown: TabItem[]; hidden: number } {
  if (items.length <= TABS.maxVisible) return { shown: [...items], hidden: 0 };
  const [contents, ...chapters] = items;
  const room = TABS.maxVisible - 1;
  const activeAt = Math.max(0, chapters.findIndex((item) => item.active));
  const start = Math.min(Math.max(0, activeAt - Math.floor(room / 2)), chapters.length - room);
  return { shown: [contents, ...chapters.slice(start, start + room)], hidden: chapters.length - room };
}

export interface StripItem {
  key: string;
  kind: 'opener' | 'day' | 'custom';
  dayNumber: number | null;
  page: number | null;
  upcoming: boolean;
  index: number;
}

export function chapterStrip(seq: readonly BookLeaf[], tripId: string, dayNumberOf: (leaf: BookLeaf) => number | null): StripItem[] {
  return seq.flatMap((leaf, index) =>
    leaf.tripId === tripId && (leaf.kind === 'opener' || leaf.kind === 'day' || leaf.kind === 'custom')
      ? [{ key: leaf.key, kind: leaf.kind, dayNumber: leaf.kind === 'day' ? dayNumberOf(leaf) : null, page: leaf.number, upcoming: leaf.upcoming, index }]
      : []
  );
}

export interface DayPosition {
  day: number;
  total: number;
  today: boolean;
}

/** "Day N of M" for a day page: M is the last numbered day of the trip. */
export function dayPosition(trip: JournalTripDto, dayId: string | null | undefined, today: string): DayPosition | null {
  const days = trip.days ?? [];
  const current = dayId ? days.find((day) => day.dayId === dayId) : undefined;
  if (!current || current.dayNumber == null) return null;
  return { day: current.dayNumber, total: Math.max(...days.map((day) => day.dayNumber ?? 0)), today: today !== '' && current.date === today };
}
