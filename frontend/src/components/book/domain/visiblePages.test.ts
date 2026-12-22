import { describe, expect, it } from 'vitest';
import { BOOK_SCOPE_ID, BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from './bookScope';
import type { BookLeaf } from './bookSequence';
import { visiblePages } from './visiblePages';

const leaf = (kind: string, extra: Partial<BookLeaf> = {}) => ({ key: kind, kind, ...extra }) as BookLeaf;
const chapter = (tripId: string) => (tripId === 'trip' ? { doc: { pages: [{ id: 'first' }, { id: 'second' }] } } : undefined);

describe('visiblePages', () => {
  it('names the bookplate and the first contents page in the book scope', () => {
    expect(visiblePages({ left: leaf('inside-cover'), right: leaf('contents') }, chapter)).toEqual([
      { tripId: BOOK_SCOPE_ID, pageId: BOOKPLATE_PAGE_ID },
      { tripId: BOOK_SCOPE_ID, pageId: CONTENTS_PAGE_ID },
    ]);
  });

  it('takes chapter pages left to right and skips what has no page', () => {
    const view = { left: leaf('contents', { pageIndex: 1 }), right: leaf('day', { tripId: 'trip', pageIndex: 1 }) };
    expect(visiblePages(view, chapter)).toEqual([{ tripId: 'trip', pageId: 'second' }]);
    expect(visiblePages({ left: leaf('day', { tripId: 'gone', pageIndex: 0 }), right: leaf('day', { tripId: 'trip', pageIndex: 9 }) }, chapter)).toEqual([]);
  });
});
