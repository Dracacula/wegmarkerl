import type { JournalTripDto } from '@/lib/types';
import { PAGE_STACK, TABS } from '../config/shell';
import { isHiddenChapter, type JournalBookDocument } from './bookDocument';
import { resolveChapterTabs } from './chapterTabs';
import { spreadAt, type BookLeaf } from './bookSequence';
import type { BookMode } from './stageScale';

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

export function chapterOpenerIndex(seq: readonly BookLeaf[], tripId: string): number {
  return seq.findIndex((leaf) => leaf.tripId === tripId && leaf.kind !== 'padding');
}

export function contentsIndex(seq: readonly BookLeaf[]): number {
  return seq.findIndex((leaf) => leaf.kind === 'contents');
}

export function todayMatcher(
  trips: readonly JournalTripDto[],
  dayIdOf: (leaf: BookLeaf) => string | undefined,
  today: string
): (leaf: BookLeaf) => boolean {
  const dates = new Map<string, string | null>();
  for (const trip of trips) for (const day of trip.days ?? []) dates.set(day.dayId, day.date);
  return (leaf) => {
    if (!today || leaf.kind !== 'day') return false;
    const dayId = dayIdOf(leaf);
    return dayId !== undefined && dates.get(dayId) === today;
  };
}

export function todayLeafIndex(
  seq: readonly BookLeaf[],
  trips: readonly JournalTripDto[],
  dayIdOf: (leaf: BookLeaf) => string | undefined,
  today: string
): number {
  return seq.findIndex(todayMatcher(trips, dayIdOf, today));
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
    .filter((trip) => !isHiddenChapter(book, trip.tripId))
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

/** The leaf to show when somebody else removed the open one: the next of its chapter, else the one before. */
export function survivingLeaf(before: readonly BookLeaf[], now: readonly BookLeaf[], key: string): BookLeaf | undefined {
  const at = before.findIndex((leaf) => leaf.key === key);
  if (at < 0) return undefined;
  const { tripId } = before[at];
  const left = new Map(now.map((leaf) => [leaf.key, leaf]));
  const sameChapter = (leaf: BookLeaf) => leaf.tripId === tripId && left.has(leaf.key);
  const survivor = before.slice(at + 1).find(sameChapter) ?? before.slice(0, at).filter(sameChapter).pop();
  if (survivor) return left.get(survivor.key);
  return tripId ? now.find((leaf) => leaf.tripId === tripId) : undefined;
}
