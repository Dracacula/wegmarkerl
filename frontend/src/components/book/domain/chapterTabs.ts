import type { JournalBookDocument } from './bookDocument';
import { DIVIDERS, TAB_COLOURS } from './catalog';

export interface ChapterTabLook {
  colour: string;
  divider: string;
}

/** Chapters the book lists, in book order: the ones whose colours cycle. */
export function listedTripIds(book: JournalBookDocument, tripIds: readonly string[]): string[] {
  return tripIds.filter((id) => book.contents.chapters[id]?.hidden !== true);
}

/** The one place a chapter's tab colour and divider are decided: contents, fore-edge tabs and phone flags all read it. */
export function resolveChapterTab(book: JournalBookDocument, tripId: string, tripIds: readonly string[]): ChapterTabLook {
  const entry = book.contents.chapters[tripId];
  const place = Math.max(0, listedTripIds(book, tripIds).indexOf(tripId));
  const colour = entry?.colour && TAB_COLOURS.includes(entry.colour) ? entry.colour : TAB_COLOURS[place % TAB_COLOURS.length];
  const divider = entry?.divider && DIVIDERS.includes(entry.divider) ? entry.divider : DIVIDERS[0];
  return { colour, divider };
}

export function resolveChapterTabs(book: JournalBookDocument, tripIds: readonly string[]): Map<string, ChapterTabLook> {
  return new Map(tripIds.map((id) => [id, resolveChapterTab(book, id, tripIds)]));
}
