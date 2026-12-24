import { describe, expect, it } from 'vitest';
import { defaultBookDocument, type JournalBookDocument } from '../domain/bookDocument';
import type { JournalDocumentV2, JournalPageDocV2 } from '../domain/chapterDocument';
import { doc, note, page } from '../domain/fixtures.testutil';
import { deletePage, restoreDayPage } from '../domain/pageOps';
import { withChapterTab, withMarker, withMarkerPatch, withoutMarker } from '../domain/bookEdits';
import { BookHistory, type RestoredDocuments } from './bookHistory';

const TRIP = '33333333-3333-4333-8333-333333333333';

function setup() {
  let book = defaultBookDocument();
  const host = {
    chapterDocs: () => new Map<string, JournalDocumentV2>(),
    bookDoc: () => book,
    restore: (entry: RestoredDocuments) => {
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
});

describe('undo in a chapter others edit too', () => {
  const write =
    (id: string, text: string) =>
    (d: JournalDocumentV2): JournalDocumentV2 => ({ ...d, pages: d.pages.map((p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? ({ ...e, text } as typeof e) : e)) })) });
  const texts = (d: JournalDocumentV2) => d.pages.flatMap((p) => p.elements).map((e) => (e as { text: string }).text);
  const lone = doc(page('c1', [note('a', { text: 'a' }), note('b', { text: 'b' })]), page('c2', [note('c', { text: 'c' })]));

  function shared(start = lone) {
    let current = start;
    const book = defaultBookDocument();
    const history = new BookHistory(
      {
        chapterDocs: () => new Map([[TRIP, current]]),
        bookDoc: () => book,
        restore: ({ chapters }) => {
          if (chapters[TRIP]) current = chapters[TRIP];
        },
      },
      () => {}
    );
    history.rebase(TRIP, current);
    return {
      history,
      texts: () => texts(current),
      get doc() {
        return current;
      },
      mine(change: (d: JournalDocumentV2) => JournalDocumentV2, commit = true) {
        current = change(current);
        if (commit) history.commit('mine');
      },
      others(change: (d: JournalDocumentV2) => JournalDocumentV2) {
        const before = current;
        current = change(current);
        history.takeNews(TRIP, { base: before, theirs: current, before, after: current });
      },
    };
  }

  it('takes back and brings back only my own change', () => {
    const s = shared();
    s.mine(write('a', 'mine'));
    s.others(write('c', 'theirs'));
    s.history.undo();
    expect(s.texts()).toEqual(['a', 'b', 'theirs']);
    s.others(write('b', 'theirs too'));
    s.history.redo();
    expect(s.texts()).toEqual(['mine', 'theirs too', 'theirs']);
  });

  it('never makes others’ changes a step of mine', () => {
    const s = shared();
    s.others(write('c', 'theirs'));
    s.history.commit('nothing of mine');
    expect(s.history.canUndo).toBe(false);
  });

  it('keeps an open edit apart from news that arrive before it becomes a step', () => {
    const s = shared();
    s.mine(write('a', 'typing'), false);
    s.others(write('c', 'theirs'));
    s.history.commit('text');
    s.history.undo();
    expect(s.texts()).toEqual(['a', 'b', 'theirs']);
  });

  it('skips a step whose change somebody replaced', () => {
    const s = shared();
    s.mine(write('a', 'mine'));
    s.mine(write('b', 'mine'));
    s.others(write('b', 'theirs'));
    s.history.undo();
    expect(s.texts()).toEqual(['a', 'theirs', 'c']);
    expect(s.history.canUndo).toBe(false);
  });

  describe('bringing a day back', () => {
    const days = [{ dayId: 'd1', dayNumber: 1 }];
    const withDay: JournalDocumentV2 = { ...doc(page('p1', [note('old', { text: 'old' })], { kind: 'day', dayId: 'd1', dayNumber: 1 })), generatedDayKeys: ['d1'] };
    const fill = (elements: JournalPageDocV2['elements'], extra: Partial<JournalPageDocV2> = {}) => (d: JournalDocumentV2): JournalDocumentV2 => ({
      ...d,
      generatedDayKeys: ['d1'],
      pages: d.pages.map((p) => (p.dayId === 'd1' ? { ...p, elements: [...p.elements, ...elements], ...extra } : p)),
    });
    const restoredAndFilled = () => {
      const s = shared(withDay);
      s.mine((d) => deletePage(d, 'p1'));
      s.mine((d) => restoreDayPage(d, 'd1', days));
      s.others(fill([note('auto', { text: 'auto' })]));
      return s;
    };

    it('undo takes the day away again together with what was filled in for it', () => {
      const s = restoredAndFilled();
      s.history.undo();
      expect(s.doc.pages).toEqual([]);
      expect(s.doc.removedDayKeys).toEqual(['d1']);
    });

    it('the next undo brings back the deleted page as it was, once', () => {
      const s = restoredAndFilled();
      s.history.undo();
      s.history.undo();
      expect(s.doc.pages.map((p) => p.id)).toEqual(['p1']);
      expect(s.texts()).toEqual(['old']);
      expect(s.doc.removedDayKeys).toEqual([]);
    });

    it('redo brings the day back filled', () => {
      const s = restoredAndFilled();
      s.history.undo();
      s.history.redo();
      expect(s.texts()).toEqual(['auto']);
      expect(s.doc.removedDayKeys).toEqual([]);
    });

    it('undo never takes away what somebody else arranged on it', () => {
      const s = restoredAndFilled();
      s.others(fill([note('theirs', { text: 'theirs' })], { arrangedBy: 'user' }));
      s.history.undo();
      expect(s.texts()).toContain('theirs');
    });
  });
});
