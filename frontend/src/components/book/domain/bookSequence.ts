import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { isHiddenChapter, type JournalBookDocument } from './bookDocument';
import { isUpcoming, parseChapterDocument, type JournalPageDocV2 } from './chapterDocument';
import { resolveContentsDays } from './contentsDays';
import { contentsPageCount, contentsPageOf } from './contentsFit';

export type BookLeafKind =
  | 'cover'
  | 'inside-cover'
  | 'contents'
  | 'opener'
  | 'day'
  | 'custom'
  | 'archive'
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
  titleOverride: string | null;
  hidden: boolean;
  planned: boolean;
  dayCount: number;
  days: ContentsDayRow[];
}

const FRONT_MATTER_LEAVES = 2;

export const archivedCount = (trips: readonly JournalTripDto[]): number => trips.reduce((sum, trip) => sum + (trip.sharing?.archivedChapterCount ?? 0), 0);

export const hasDedication = (book: JournalBookDocument): boolean => Boolean(book.contents.dedication?.trim());

type LeafDraft = Omit<BookLeaf, 'number'>;

function chapterLeaves(tripId: string, pages: readonly JournalPageDocV2[], days: readonly JournalDayDto[], today: string): LeafDraft[] {
  if (pages.length === 0) {
    return [{ key: `${tripId}:opener`, kind: 'opener', tripId, upcoming: false }];
  }

  const dateByDayId = new Map(days.map((d) => [d.dayId, d.date]));
  let upcoming = false;
  return pages.map((page, pageIndex) => {
    if (page.kind === 'day') {
      upcoming = isUpcoming(dateByDayId.get(page.dayId ?? '') ?? null, today);
    }
    const leafUpcoming = page.kind === 'opener' ? false : upcoming;
    return {
      key: `${tripId}:${page.id}`,
      kind: page.kind,
      tripId,
      pageIndex,
      upcoming: leafUpcoming,
    };
  });
}

export function buildBookSequence(
  trips: readonly JournalTripDto[],
  book: JournalBookDocument,
  today: string
): BookLeaf[] {
  // The server (AtlasService.GetJournalAsync) is the only chronological sorter; the order given is the book order.
  const ordered = trips;
  const listed = ordered.filter((trip) => !isHiddenChapter(book, trip.tripId)).length;
  const contentsPages = contentsPageCount(listed, {
    hasDedication: hasDedication(book),
    anyHidden: ordered.some((trip) => isHiddenChapter(book, trip.tripId)),
    archiveLink: archivedCount(ordered) > 0,
  });

  const drafts: LeafDraft[] = [
    { key: 'cover', kind: 'cover', upcoming: false },
    { key: 'inside-cover', kind: 'inside-cover', upcoming: false },
    ...Array.from(
      { length: contentsPages },
      (_, i): LeafDraft => ({ key: `contents-${i}`, kind: 'contents', pageIndex: i, upcoming: false })
    ),
  ];

  for (const trip of ordered) {
    if (drafts.length % 2 === 0) {
      drafts.push({ key: `padding-${trip.tripId}`, kind: 'padding', upcoming: false });
    }
    drafts.push(...chapterLeaves(trip.tripId, parseChapterDocument(trip.activeChapter?.documentJson).pages, trip.days ?? [], today));
  }

  return drafts.map((leaf, index) => ({
    ...leaf,
    number: index < FRONT_MATTER_LEAVES ? null : index - FRONT_MATTER_LEAVES + 1,
  }));
}

export function buildShareSequence(
  tripId: string,
  pages: readonly JournalPageDocV2[],
  days: readonly JournalDayDto[],
  today: string
): BookLeaf[] {
  const drafts: LeafDraft[] = [{ key: 'cover', kind: 'cover', upcoming: false }, ...chapterLeaves(tripId, pages, days, today)];
  return drafts.map((leaf, index) => ({ ...leaf, number: index === 0 ? null : index }));
}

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

export function contentsPageRows(rows: readonly ContentsRow[], pageIndex: number, dedication: boolean): ContentsRow[] {
  const paging = { hasDedication: dedication, anyHidden: rows.some((row) => row.hidden) };
  let listed = 0;
  return rows.filter((row) => {
    const page = contentsPageOf(row.hidden ? Math.max(0, listed - 1) : listed++, paging);
    return page === pageIndex;
  });
}

const lastOf = (seq: readonly BookLeaf[], kind: BookLeafKind): number => seq.reduce((last, leaf, index) => (leaf.kind === kind ? index : last), -1);

export const lastContentsIndex = (seq: readonly BookLeaf[]): number => lastOf(seq, 'contents');

export function leafIndexOf(seq: readonly BookLeaf[], key: string | null): number {
  if (!key) return -1;
  const found = seq.findIndex((leaf) => leaf.key === key);
  if (found >= 0) return found;
  if (key.startsWith('archive-')) return Math.max(lastOf(seq, 'archive'), lastContentsIndex(seq));
  return key.startsWith('contents-') ? lastContentsIndex(seq) : -1;
}

export function listedChapterCount(seq: readonly BookLeaf[], book: JournalBookDocument): number {
  const trips = new Set(seq.flatMap((leaf) => (leaf.tripId && leaf.kind !== 'padding' ? [leaf.tripId] : [])));
  return [...trips].filter((tripId) => !isHiddenChapter(book, tripId)).length;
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

  const daysSetting = resolveContentsDays(book.contents.days, listedChapterCount(seq, book));

  for (const [tripId, leaves] of byTrip) {
    const entry = book.contents.chapters[tripId];
    const hidden = isHiddenChapter(book, tripId);
    if (hidden && !options.includeHidden) continue;

    const dayLeaves = leaves.filter((l) => l.kind === 'day');
    const listsDays = !hidden && (daysSetting === 'all' || (daysSetting === 'current' && tripId === openTripId));
    rows.push({
      tripId,
      leafKey: leaves[0].key,
      number: leaves[0].number,
      titleOverride: entry?.title ?? null,
      hidden,
      planned: dayLeaves.length > 0 && dayLeaves.every((l) => l.upcoming),
      dayCount: dayLeaves.length,
      days: listsDays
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
