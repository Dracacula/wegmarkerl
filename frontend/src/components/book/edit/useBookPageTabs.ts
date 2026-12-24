import { useTranslation } from 'react-i18next';
import type { JournalBookDocument } from '../domain/bookDocument';
import { listedChapterCount, type BookLeaf } from '../domain/bookSequence';
import type { ChapterTabLook } from '../domain/chapterTabs';
import type { BookEdits } from '../state/editingApi';
import { bookplateTab, chapterTab, contentsTab } from './pageTabs';
import type { TrayPageTab } from './Tray';

interface Options {
  view: { left?: BookLeaf; right?: BookLeaf };
  doc: JournalBookDocument;
  looks: ReadonlyMap<string, ChapterTabLook>;
  sequence: readonly BookLeaf[];
  edits: BookEdits;
}

export function useBookPageTabs({ view, doc, looks, sequence, edits }: Options): TrayPageTab[] {
  const { t } = useTranslation();
  const open = [view.left, view.right];
  const tripId = [view.right, view.left].find((leaf) => leaf?.tripId && leaf.kind !== 'padding')?.tripId;
  const look = tripId ? looks.get(tripId) : undefined;
  return [
    open.some((leaf) => leaf?.kind === 'inside-cover') ? bookplateTab(t, doc.bookplate, edits) : undefined,
    open.some((leaf) => leaf?.kind === 'contents') ? contentsTab(t, doc.contents, listedChapterCount(sequence, doc), edits) : undefined,
    tripId && look ? chapterTab(t, tripId, look, edits) : undefined,
  ].filter((tab) => tab !== undefined);
}
