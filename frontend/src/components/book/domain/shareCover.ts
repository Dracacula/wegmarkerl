import type { SharedJournalCoverDto } from '@/lib/types';
import { parseBookDocument, type JournalBookDocument } from './bookDocument';

/** The cover a link shows, as a book document, so it goes through the same option checks as the owner's. A cover without a title carries the trip's. */
export function shareBookDocument(cover: SharedJournalCoverDto | null, tripTitle: string): JournalBookDocument {
  const doc = parseBookDocument(cover ? JSON.stringify({ cover }) : null);
  return doc.cover.title?.trim() ? doc : { ...doc, cover: { ...doc.cover, title: tripTitle } };
}
