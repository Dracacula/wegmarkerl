import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import type { JournalBookDocument } from './bookDocument';
import { isUpcoming, parseChapterDocument } from './chapterDocument';

export type BookLeafKind =
  | 'cover'
  | 'inside-cover'
  | 'contents'
  | 'opener'
  | 'day'
  | 'custom'
  | 'padding';

export interface BookLeaf {
  key: string;
  kind: BookLeafKind;
  tripId?: string;
  pageIndex?: number;
  number: number | null;
  upcoming: boolean;
}

export interface ContentsDayRow {
  leafKey: string;
  pageIndex: number;
  number: number | null;
  upcoming: boolean;
}

export interface ContentsRow {
  tripId: string;
  leafKey: string;
  number: number | null;
  /** Display-title override; the caller falls back to the trip title. */
  titleOverride: string | null;
  hidden: boolean;
  /** Every day of the chapter is still ahead (written in pencil). */
  planned: boolean;
  days: ContentsDayRow[];
}

const FRONT_MATTER_LEAVES = 2;

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Dated trips by start date, then undated ones; ties by title and id. */
function compareTrips(a: JournalTripDto, b: JournalTripDto): number {
  if (a.startDate && b.startDate) {
    const byDate = compareText(a.startDate, b.startDate);
    if (byDate) return byDate;
  } else if (a.startDate || b.startDate) {
    return a.startDate ? -1 : 1;
  }
  return compareText(a.title, b.title) || compareText(a.tripId, b.tripId);
}

type LeafDraft = Omit<BookLeaf, 'number'>;

function chapterLeaves(trip: JournalTripDto, today: string): LeafDraft[] {
  const pages = parseChapterDocument(trip.activeChapter?.documentJson).pages;
  if (pages.length === 0) {
    return [{ key: `${trip.tripId}:opener`, kind: 'opener', tripId: trip.tripId, upcoming: false }];
  }

  const dateByDayId = new Map((trip.days ?? []).map((d) => [d.dayId, d.date]));
  let upcoming = false;
  return pages.map((page, pageIndex) => {
    if (page.kind === 'day') {
      upcoming = isUpcoming(dateByDayId.get(page.dayId ?? '') ?? null, today);
    }
    const leafUpcoming = page.kind === 'opener' ? false : upcoming;
    return {
      key: `${trip.tripId}:${page.id}`,
      kind: page.kind,
      tripId: trip.tripId,
      pageIndex,
      upcoming: leafUpcoming,
    };
  });
}

export function buildBookSequence(
  trips: readonly JournalTripDto[],
  _book: JournalBookDocument,
  today: string
): BookLeaf[] {
  const ordered = [...trips].sort(compareTrips);
  const contentsPages = Math.max(1, Math.ceil(ordered.length / CONTENTS_ROWS_PER_PAGE));

  const drafts: LeafDraft[] = [
    { key: 'cover', kind: 'cover', upcoming: false },
    { key: 'inside-cover', kind: 'inside-cover', upcoming: false },
    ...Array.from(
      { length: contentsPages },
      (_, i): LeafDraft => ({ key: `contents-${i}`, kind: 'contents', pageIndex: i, upcoming: false })
    ),
  ];

  for (const trip of ordered) {
    // Even indexes are right-hand pages: the cover alone is index 0, inside cover is the first left page.
    if (drafts.length % 2 === 1) {
      drafts.push({ key: `padding-${trip.tripId}`, kind: 'padding', upcoming: false });
    }
    drafts.push(...chapterLeaves(trip, today));
  }

  return drafts.map((leaf, index) => ({
    ...leaf,
    number: index < FRONT_MATTER_LEAVES ? null : index - FRONT_MATTER_LEAVES + 1,
  }));
}

/** Cover alone, then (left, right) pairs; in single mode each leaf is its own view, shown as `right`. */
export function spreadAt(
  seq: readonly BookLeaf[],
  index: number,
  mode: 'spread' | 'single'
): { left?: BookLeaf; right?: BookLeaf } {
  if (mode === 'single') return { right: seq[index] };
  if (index <= 0) return { right: seq[0] };
  const leftIndex = index % 2 === 1 ? index : index - 1;
  return { left: seq[leftIndex], right: seq[leftIndex + 1] };
}

export function contentsRows(
  seq: readonly BookLeaf[],
  book: JournalBookDocument,
  openTripId?: string,
  options: { includeHidden?: boolean } = {}
): ContentsRow[] {
  const rows: ContentsRow[] = [];
  const byTrip = new Map<string, BookLeaf[]>();
  for (const leaf of seq) {
    if (!leaf.tripId || leaf.kind === 'padding') continue;
    const list = byTrip.get(leaf.tripId);
    if (list) list.push(leaf);
    else byTrip.set(leaf.tripId, [leaf]);
  }

  for (const [tripId, leaves] of byTrip) {
    const entry = book.contents.chapters[tripId];
    const hidden = entry?.hidden === true;
    if (hidden && !options.includeHidden) continue;

    const dayLeaves = leaves.filter((l) => l.kind === 'day');
    rows.push({
      tripId,
      leafKey: leaves[0].key,
      number: leaves[0].number,
      titleOverride: entry?.title ?? null,
      hidden,
      planned: dayLeaves.length > 0 && dayLeaves.every((l) => l.upcoming),
      days:
        tripId === openTripId
          ? dayLeaves.map((l) => ({
              leafKey: l.key,
              pageIndex: l.pageIndex!,
              number: l.number,
              upcoming: l.upcoming,
            }))
          : [],
    });
  }
  return rows;
}
