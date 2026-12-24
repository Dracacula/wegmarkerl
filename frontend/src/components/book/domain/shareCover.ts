import type { SharedJournalCoverDto } from '@/lib/types';
import { parseBookDocument, type JournalBookDocument } from './bookDocument';

export function shareBookDocument(cover: SharedJournalCoverDto | null, tripTitle: string): JournalBookDocument {
  const doc = parseBookDocument(cover ? JSON.stringify({ cover }) : null);
  return doc.cover.title?.trim() ? doc : { ...doc, cover: { ...doc.cover, title: tripTitle } };
}
