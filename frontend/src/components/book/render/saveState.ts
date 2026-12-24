import { BOOK_SCOPE_ID } from '../domain/bookScope';
import type { UseBookResult } from '../state/useBook';
import type { SyncBarEntry } from './SyncBar';
import { isFailed } from '../state/revisionedDocumentController';

export type SaveState = 'saved' | 'saving' | 'failing';

export function saveState(book: Pick<UseBookResult, 'chapter'>, chapterIds: readonly string[]): SaveState {
  const statuses = chapterIds.flatMap((id) => {
    const doc = book.chapter(id);
    return doc ? [doc.status] : [];
  });
  if (statuses.some(isFailed)) return 'failing';
  return statuses.includes('saving') ? 'saving' : 'saved';
}

/** Always watches the book document: its cover, bookplate and contents edits would otherwise fail silently. */
export function syncEntries(
  visibleTripIds: readonly string[],
  trips: readonly { tripId: string; title: string }[],
  bookTitle: string
): SyncBarEntry[] {
  const chapters = [...new Set(visibleTripIds)].flatMap((tripId) => {
    const trip = trips.find((candidate) => candidate.tripId === tripId);
    return trip ? [{ tripId, title: trip.title }] : [];
  });
  return [...chapters, { tripId: BOOK_SCOPE_ID, title: bookTitle }];
}
