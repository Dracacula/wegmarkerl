import type { JournalBookDocument } from '../domain/bookDocument';
import { BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from '../domain/bookScope';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';

/** The decor page a front-matter leaf carries, its elements bottom first; only the first contents page has one. */
export function leafDecor(leaf: BookLeaf, book: JournalBookDocument): { pageId: string; elements: JournalElement[] } | null {
  const sorted = (list: readonly JournalElement[]) => [...list].sort((a, b) => a.zIndex - b.zIndex);
  if (leaf.kind === 'contents' && (leaf.pageIndex ?? 0) === 0) return { pageId: CONTENTS_PAGE_ID, elements: sorted(book.contents.decor) };
  if (leaf.kind === 'inside-cover') return { pageId: BOOKPLATE_PAGE_ID, elements: sorted(book.bookplate.decor) };
  return null;
}
