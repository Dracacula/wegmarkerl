import { describe, expect, it } from 'vitest';
import { defaultBookDocument, type JournalBookDocument } from '../domain/bookDocument';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { withChapterTab, withMarker, withMarkerPatch, withoutMarker } from '../domain/bookEdits';
import { BookHistory, type HistoryEntry } from './bookHistory';

const TRIP = '33333333-3333-4333-8333-333333333333';

function setup() {
  let book = defaultBookDocument();
  const host = {
    chapterDocs: () => new Map<string, JournalDocumentV2>(),
    bookDoc: () => book,
    restore: (entry: HistoryEntry) => {
      if (entry.book) book = entry.book;
    },
  };
  const history = new BookHistory(host, () => {});
  history.rebase('book', book);
  return {
    history,
    get book() {
      return book;
    },
    edit(label: string, change: (doc: JournalBookDocument) => JournalBookDocument) {
      book = change(book);
      history.commit(label);
    },
  };
}

describe('book history over the v3 document', () => {
  const edits: Array<[string, (doc: JournalBookDocument) => JournalBookDocument]> = [
    ['contents design', (d) => ({ ...d, contents: { ...d.contents, design: 'route' } })],
    ['contents days', (d) => ({ ...d, contents: { ...d.contents, days: 'all' } })],
    ['bookplate design', (d) => ({ ...d, bookplate: { ...d.bookplate, design: 'library-card' } })],
    ['bookplate decor', (d) => ({ ...d, bookplate: { ...d.bookplate, decor: [{ id: 'e', type: 'sticker', x: 1, y: 1, w: 10, h: 10, rotation: 0, zIndex: 1 } as never] } })],
    ['chapter colour', (d) => ({ ...d, contents: { ...d.contents, chapters: { [TRIP]: { colour: 'brass', divider: 'flag' } } } })],
    ['chapter tab pick', (d) => withChapterTab(d, TRIP, { colour: 'oxblood', divider: 'folder' })],
    ['cover label', (d) => ({ ...d, cover: { ...d.cover, labelShape: 'oval', windowShape: 'arch' } })],
    ['add marker', (d) => ({ ...d, markers: [{ id: 'm', kind: 'tab', anchor: { chapterTripId: TRIP }, edge: 'top', offset: 10, colour: 'navy' }] })],
  ];

  it.each(edits)('undoes and redoes %s as one step, exactly', (_name, change) => {
    const s = setup();
    const before = s.book;
    s.edit('change', change);
    const after = s.book;
    expect(s.history.depth).toBe(1);
    s.history.undo();
    expect(s.book).toBe(before);
    s.history.redo();
    expect(s.book).toBe(after);
  });

  it('undoes a marker move back to the earlier position', () => {
    const s = setup();
    s.edit('add', (d) => ({
      ...d,
      markers: [{ id: 's', kind: 'sticky', anchor: { chapterTripId: TRIP, pageId: 'p' }, text: 'x', tint: 'rose', x: 10, y: 10, w: 20, rotation: 0 }],
    }));
    const placed = s.book;
    s.edit('move', (d) => ({ ...d, markers: d.markers.map((m) => ({ ...m, x: 40, y: 50 })) }));
    s.history.undo();
    expect(s.book).toBe(placed);
    expect(s.book.markers[0]).toMatchObject({ x: 10, y: 10 });
    s.history.undo();
    expect(s.book.markers).toEqual([]);
  });
});

describe('book history over marker edits', () => {
  const sticky = { id: 'm', kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 20, rotation: 0, text: 'n', tint: 'butter' } as const;

  it('a finished drag is one undo step back to the old position, and a delete is one step too', () => {
    const s = setup();
    s.edit('add', (d) => withMarker(d, sticky));
    s.edit('marker', (d) => withMarkerPatch(d, 'm', { x: 33, y: 44 }));
    expect(s.history.depth).toBe(2);
    s.history.undo();
    expect(s.book.markers[0]).toMatchObject({ x: 10, y: 10 });
    s.history.redo();
    s.edit('marker-delete', (d) => withoutMarker(d, 'm'));
    expect(s.book.markers).toEqual([]);
    s.history.undo();
    expect(s.book.markers[0]).toMatchObject({ x: 33, y: 44 });
  });

  it('live patches during a drag are one step when committed once', () => {
    const s = setup();
    s.edit('add', (d) => withMarker(d, sticky));
    const before = s.history.depth;
    s.edit('marker', (d) => withMarkerPatch(withMarkerPatch(withMarkerPatch(d, 'm', { x: 12 }), 'm', { x: 18 }), 'm', { x: 25 }));
    expect(s.history.depth).toBe(before + 1);
  });
});
