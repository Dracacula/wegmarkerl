import { archiveLeafKey } from '../domain/archivePages';
import type { JournalTripDto } from '@/lib/types';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import type { JournalBookDocument } from '../domain/bookDocument';
import type { ContentsDayRow, ContentsRow } from '../domain/bookSequence';
import { parseChapterDocument, type JournalPageDocV2 } from '../domain/chapterDocument';
import { resolveChapterTab } from '../domain/chapterTabs';
import { findDay } from '../domain/dayScope';
import type { ContentsDayEntry, ContentsEntry } from './contents/types';
import { formatPageDate, LONG_DAY_FORMAT } from './pageDates';

const MONTH_YEAR: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };

interface Context {
  book: JournalBookDocument;
  /** Every chapter in book order, hidden ones too: a chapter's colour follows its place. */
  tripIds: readonly string[];
  today: string;
  locale: string;
}

function dayEntry(trip: JournalTripDto, day: ContentsDayRow, pages: readonly JournalPageDocV2[], { today, locale }: Context): ContentsDayEntry {
  const dayId = pages[day.pageIndex]?.dayId;
  const found = findDay(trip, dayId);
  return {
    leafKey: day.leafKey,
    title: found?.title.trim() || formatPageDate(found?.date, locale, LONG_DAY_FORMAT),
    dayNumber: found?.dayNumber ?? null,
    pageNumber: day.number,
    isToday: found?.date === today,
    upcoming: day.upcoming,
  };
}

export const ARCHIVE_ENTRY_ID = 'archive';

/** The link to the archive reads like a chapter in every contents design. */
export function archiveEntry({ title, detail, pageNumber }: { title: string; detail: string; pageNumber: number | null }): ContentsEntry {
  return {
    leafKey: archiveLeafKey(0),
    tripId: ARCHIVE_ENTRY_ID,
    title,
    detail,
    date: detail,
    pageNumber,
    planned: false,
    hidden: false,
    open: false,
    colour: 'var(--book-ink-3)',
    dayTotal: 0,
    days: [],
    more: 0,
  };
}

export function contentsEntry(row: ContentsRow, trip: JournalTripDto, fit: { shown: number; more: number }, context: Context): ContentsEntry {
  const colourId = resolveChapterTab(context.book, row.tripId, context.tripIds).colour;
  const days = row.days.slice(0, fit.shown);
  const pages = days.length > 0 ? parseChapterDocument(trip.activeChapter?.documentJson).pages : [];
  return {
    leafKey: row.leafKey,
    tripId: row.tripId,
    title: row.titleOverride?.trim() || trip.title,
    date: formatPageDate(trip.startDate, context.locale, MONTH_YEAR),
    pageNumber: row.number,
    planned: row.planned,
    hidden: row.hidden,
    open: row.days.length > 0,
    colour: CHAPTER_COLOUR_TOKENS[colourId],
    dayTotal: row.dayCount,
    days: days.map((day) => dayEntry(trip, day, pages, context)),
    more: fit.more,
  };
}
