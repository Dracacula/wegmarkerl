import { describe, expect, it } from 'vitest';
import { defaultBookDocument } from '../domain/bookDocument';
import { BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from '../domain/bookScope';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';
import { leafDecor } from './leafDecor';

const leaf = (kind: BookLeaf['kind'], pageIndex?: number) => ({ key: kind, kind, pageIndex }) as BookLeaf;
const element = (id: string, zIndex: number) => ({ id, zIndex }) as JournalElement;

describe('leafDecor', () => {
  const book = defaultBookDocument();
  book.contents.decor = [element('b', 2), element('a', 1)];
  book.bookplate.decor = [element('c', 1)];

  it('gives the first contents page its decor, bottom first, without reordering the document', () => {
    expect(leafDecor(leaf('contents'), book)).toEqual({ pageId: CONTENTS_PAGE_ID, elements: [element('a', 1), element('b', 2)] });
    expect(book.contents.decor.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('gives the inside cover the bookplate decor', () => {
    expect(leafDecor(leaf('inside-cover'), book)?.pageId).toBe(BOOKPLATE_PAGE_ID);
  });

  it('has none for later contents pages and other leaves', () => {
    expect(leafDecor(leaf('contents', 1), book)).toBeNull();
    expect(leafDecor(leaf('padding'), book)).toBeNull();
  });
});
