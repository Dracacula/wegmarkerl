import { BOOK_SCOPE_ID, BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from './bookScope';
import type { BookLeaf } from './bookSequence';

export function visiblePages(
  view: { left?: BookLeaf; right?: BookLeaf },
  chapter: (tripId: string) => { doc: { pages: readonly { id: string }[] } } | undefined
): { tripId: string; pageId: string }[] {
  return [view.left, view.right].flatMap((leaf) => {
    if (leaf?.kind === 'contents' && (leaf.pageIndex ?? 0) === 0) return [{ tripId: BOOK_SCOPE_ID, pageId: CONTENTS_PAGE_ID }];
    if (leaf?.kind === 'inside-cover') return [{ tripId: BOOK_SCOPE_ID, pageId: BOOKPLATE_PAGE_ID }];
    const page = leaf?.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex] : undefined;
    return page ? [{ tripId: leaf!.tripId!, pageId: page.id }] : [];
  });
}
