import { describe, expect, it } from 'vitest';
import { BOOK_LIMITS } from '../config/stage';
import { defaultBookDocument } from './bookDocument';
import { BOOKPLATE_PAGE_ID, bookDecorDocument, CONTENTS_PAGE_ID, withBookDecorDocument } from './bookScope';
import type { JournalElement } from './chapterTypes';

const sticker = (id: string, extra: Record<string, unknown> = {}): JournalElement =>
  ({ id, type: 'sticker', stickerId: 'sunburst', x: 10, y: 10, w: 10, h: 10, rotation: 0, zIndex: 1, ...extra }) as unknown as JournalElement;

const withDecor = (contents: JournalElement[], bookplate: JournalElement[]) => {
  const book = defaultBookDocument();
  return { ...book, contents: { ...book.contents, decor: contents }, bookplate: { ...book.bookplate, decor: bookplate } };
};

describe('the book decor document', () => {
  it('has one page for the contents decor and one for the bookplate decor', () => {
    const book = withDecor([sticker('c1')], [sticker('b1'), sticker('b2')]);
    const doc = bookDecorDocument(book);
    expect(doc.pages.map((p) => p.id)).toEqual([CONTENTS_PAGE_ID, BOOKPLATE_PAGE_ID]);
    expect(doc.pages[0].elements.map((e) => e.id)).toEqual(['c1']);
    expect(doc.pages[1].elements.map((e) => e.id)).toEqual(['b1', 'b2']);
  });

  it('keeps its identity while neither decor list changes', () => {
    const book = withDecor([sticker('c1')], [sticker('b1')]);
    expect(bookDecorDocument(book)).toBe(bookDecorDocument({ ...book, cover: { ...book.cover } }));
    expect(bookDecorDocument(book)).not.toBe(bookDecorDocument({ ...book, bookplate: { ...book.bookplate, decor: [sticker('b1')] } }));
  });

  it('writes a bookplate edit back without touching the contents decor, and the other way round', () => {
    const book = withDecor([sticker('c1')], [sticker('b1')]);
    const doc = bookDecorDocument(book);
    const moved = withBookDecorDocument(book, { ...doc, pages: [doc.pages[0], { ...doc.pages[1], elements: [sticker('b1', { x: 50 }), sticker('b2')] }] });
    expect(moved.bookplate.decor.map((e) => [e.id, e.x])).toEqual([['b1', 50], ['b2', 10]]);
    expect(moved.contents.decor).toBe(book.contents.decor);

    const back = withBookDecorDocument(book, { ...doc, pages: [{ ...doc.pages[0], elements: [] }, doc.pages[1]] });
    expect(back.contents.decor).toEqual([]);
    expect(back.bookplate.decor).toBe(book.bookplate.decor);
  });

  it('returns the same book when nothing changed', () => {
    const book = withDecor([sticker('c1')], [sticker('b1')]);
    expect(withBookDecorDocument(book, bookDecorDocument(book))).toBe(book);
  });

  it('keeps only photos and stickers, up to the decor limit, on both pages', () => {
    const book = withDecor([], []);
    const doc = bookDecorDocument(book);
    const many = Array.from({ length: BOOK_LIMITS.decorElements + 5 }, (_, i) => sticker(`s${i}`));
    const note = { ...sticker('n'), type: 'note' } as unknown as JournalElement;
    const next = withBookDecorDocument(book, { ...doc, pages: [{ ...doc.pages[0], elements: [note, ...many] }, { ...doc.pages[1], elements: [note, sticker('ok')] }] });
    expect(next.contents.decor).toHaveLength(BOOK_LIMITS.decorElements);
    expect(next.contents.decor.every((e) => e.type === 'sticker')).toBe(true);
    expect(next.bookplate.decor.map((e) => e.id)).toEqual(['ok']);
  });
});
