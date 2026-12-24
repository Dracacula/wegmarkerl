import { describe, expect, it } from 'vitest';
import { CHAPTER_LIMITS, ELEMENT_LIMITS } from '../config/stage';
import type { ChecklistItem, JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterTypes';
import { combineChapters, fitsLimits, reuseUnchanged } from './combineChapters';
import { doc, note, page, photo } from './fixtures.testutil';
import { deletePage, movePage } from './pageOps';
import { reparent } from './reparent';

type Edit = (document: JournalDocumentV2) => JournalDocumentV2;

const edit =
  (id: string, patch: object): Edit =>
  (d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, elements: p.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as JournalElement) : e)) })) });
const add =
  (pageId: string, ...elements: JournalElement[]): Edit =>
  (d) => ({ ...d, pages: d.pages.map((p) => (p.id === pageId ? { ...p, elements: [...p.elements, ...elements] } : p)) });
const drop =
  (id: string): Edit =>
  (d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, elements: p.elements.filter((e) => e.id !== id) })) });
const insert =
  (after: string, added: JournalPageDocV2): Edit =>
  (d) => ({ ...d, pages: d.pages.flatMap((p) => (p.id === after ? [p, added] : [p])) });
const move =
  (id: string, from: string, to: string, x = 5): Edit =>
  (d) => reparent(d, id, from, to, { x, y: 50, w: 40, h: 20 });

const DAY = '00000000-0000-4000-8000-000000000101';
const day = (id: string, elements: JournalElement[], extra: Partial<JournalPageDocV2> = {}) => page(id, elements, { kind: 'day', dayId: DAY, dayNumber: 1, ...extra });
const opener = page('op', [note('hello')], { kind: 'opener' });
const base = doc(opener, day('d1', [note('n1'), photo('p1')]), page('c1', [note('n2'), photo('p2')]), page('c2', [note('n3')]));

const pageIds = (d: JournalDocumentV2) => d.pages.map((p) => p.id);
const itemIds = (d: JournalDocumentV2, pageId: string) => d.pages.find((p) => p.id === pageId)?.elements.map((e) => e.id);
const find = (d: JournalDocumentV2, id: string) => d.pages.flatMap((p) => p.elements).find((e) => e.id === id) as (JournalElement & Record<string, unknown>) | undefined;
const sync = (mine: Edit, theirs: Edit, from = base) => combineChapters(from, mine(from), theirs(from), 'mine');
const same: Edit = (d) => d;
const sorted = (ids: readonly string[] | undefined) => [...(ids ?? [])].sort();

describe('combining two versions of a chapter', () => {
  it('takes over the only side that changed anything', () => {
    const changed = edit('n1', { text: 'x' })(base);
    expect(combineChapters(base, base, changed, 'mine')).toEqual(changed);
    expect(combineChapters(base, changed, base, 'mine')).toBe(changed);
    expect(combineChapters(base, base, structuredClone(base), 'mine')).toEqual(base);
  });

  it('keeps edits to different pages, whoever saves last', () => {
    const a = edit('n1', { text: 'from A' });
    const b = edit('n2', { text: 'from B' });
    const expected = b(a(base));
    expect(sync(a, b)).toEqual(expected);
    expect(sync(b, a)).toEqual(expected);
  });

  it('keeps both items when two people add one to the same page', () => {
    expect(sorted(itemIds(sync(add('c2', note('m')), add('c2', note('t'))), 'c2'))).toEqual(['m', 'n3', 't']);
  });

  it('keeps a move and a rewrite of the same note', () => {
    const result = find(sync(edit('n1', { x: 33, y: 44 }), edit('n1', { text: 'rewritten' })), 'n1');
    expect(result).toMatchObject({ x: 33, y: 44, text: 'rewritten' });
  });

  it('lets the preferred side win when both changed the same thing', () => {
    const a = edit('n1', { text: 'A' });
    const b = edit('n1', { text: 'B' });
    expect(find(sync(a, b), 'n1')?.text).toBe('A');
    expect(find(combineChapters(base, a(base), b(base), 'theirs'), 'n1')?.text).toBe('B');
  });

  it('never mixes two positions', () => {
    expect(find(sync(edit('n1', { x: 1 }), edit('n1', { y: 2 })), 'n1')).toMatchObject({ x: 1, y: 20 });
  });

  it('drops a field that one side cleared', () => {
    const start = edit('p1', { caption: 'old' })(base);
    expect(find(sync(edit('p1', { caption: undefined }), edit('p1', { x: 3 }), start), 'p1')?.caption).toBeUndefined();
  });

  it('keeps private text and its marker together', () => {
    const start = edit('n1', { text: 'private', legacyNote: true })(base);
    const rewritten = edit('n1', { text: 'public', legacyNote: undefined, legacyNoteEdited: true });
    const moved = edit('n1', { x: 40 });
    expect(find(sync(moved, rewritten, start), 'n1')).toMatchObject({ text: 'public', legacyNoteEdited: true, x: 40 });
    expect(find(sync(moved, rewritten, start), 'n1')?.legacyNote).toBeUndefined();
    const undone = combineChapters(rewritten(start), start, moved(rewritten(start)), 'theirs');
    expect(find(undone, 'n1')).toMatchObject({ text: 'private', legacyNote: true, x: 40 });
    expect(find(undone, 'n1')?.legacyNoteEdited).toBeUndefined();
  });
});

describe('items on the move and deleted items', () => {
  it('holds an item once when both moved it to different pages', () => {
    const result = sync(move('n1', 'd1', 'c1'), move('n1', 'd1', 'c2'));
    expect(result.pages.flatMap((p) => p.elements).filter((e) => e.id === 'n1')).toHaveLength(1);
    expect(itemIds(result, 'c1')).toContain('n1');
  });

  it('follows an item to its new page with the other side’s new text', () => {
    const result = sync(edit('n1', { text: 'new' }), move('n1', 'd1', 'c2'));
    expect(itemIds(result, 'd1')).toEqual(['p1']);
    expect(itemIds(result, 'c2')).toContain('n1');
    expect(find(result, 'n1')?.text).toBe('new');
  });

  it('deletes an item nobody else touched, on either side', () => {
    expect(find(sync(drop('n1'), edit('n2', { text: 'x' })), 'n1')).toBeUndefined();
    expect(find(sync(edit('n2', { text: 'x' }), drop('n1')), 'n1')).toBeUndefined();
  });

  it('keeps an item that one deleted while the other changed it', () => {
    expect(find(sync(drop('n1'), edit('n1', { text: 'kept' })), 'n1')?.text).toBe('kept');
    expect(find(sync(edit('n1', { text: 'kept' }), drop('n1')), 'n1')?.text).toBe('kept');
  });
});

describe('pages', () => {
  const remove = (id: string): Edit => (d) => deletePage(d, id);

  it('deletes a page nobody else touched', () => {
    expect(pageIds(sync(remove('c1'), edit('n3', { text: 'x' })))).toEqual(['op', 'd1', 'c2']);
    expect(pageIds(sync(edit('n3', { text: 'x' }), remove('c1')))).toEqual(['op', 'd1', 'c2']);
  });

  it.each([
    ['changed an item on it', edit('n2', { text: 'kept' }), ['n2', 'p2']],
    ['added an item to it', add('c1', note('new')), ['n2', 'p2', 'new']],
    ['moved an item onto it', move('n3', 'c2', 'c1'), ['n2', 'p2', 'n3']],
  ])('brings a deleted page back whole when the other %s', (_case, change, expected) => {
    for (const result of [sync(remove('c1'), change), sync(change, remove('c1'))]) {
      expect(pageIds(result)).toEqual(['op', 'd1', 'c1', 'c2']);
      expect(itemIds(result, 'c1')).toEqual(expected);
    }
  });

  it('does not bring a deleted page back because the other deleted something on it', () => {
    expect(pageIds(sync(remove('c1'), drop('n2')))).not.toContain('c1');
  });

  it('no longer lists the day of a day page that stays as removed', () => {
    const gone = sync(remove('d1'), edit('n2', { text: 'x' }));
    expect(gone.removedDayKeys).toEqual([DAY]);
    const stays = sync(remove('d1'), edit('n1', { text: 'x' }));
    expect(pageIds(stays)).toContain('d1');
    expect(stays.removedDayKeys).toEqual([]);
  });

  it('puts new pages behind the page they followed and keeps a new order', () => {
    const result = sync(insert('d1', page('m', [])), insert('c2', page('t', [])));
    expect(pageIds(result)).toEqual(['op', 'd1', 'm', 'c1', 'c2', 't']);
    const reordered = sync((d) => movePage(d, 'c2', -1), insert('c1', page('t', [])));
    expect(pageIds(reordered)).toEqual(['op', 'd1', 'c2', 'c1', 't']);
  });

  it('keeps the opener first', () => {
    const result = sync(insert('op', page('m', [])), (d) => ({ ...d, pages: [d.pages[0], page('t', []), ...d.pages.slice(1)] }));
    expect(pageIds(result)[0]).toBe('op');
    expect(sorted(pageIds(result))).toEqual(['c1', 'c2', 'd1', 'm', 'op', 't']);
  });

  it('combines page settings, fill mode and day lists', () => {
    const result = sync(
      (d) => ({ ...d, fillMode: 'manual', generatedDayKeys: ['a', 'm'] }),
      (d) => ({ ...d, generatedDayKeys: ['t'], pages: d.pages.map((p) => (p.id === 'c1' ? { ...p, layoutId: 'photo-1' } : p)) }),
      { ...base, generatedDayKeys: ['a'] }
    );
    expect(result.fillMode).toBe('manual');
    expect(sorted(result.generatedDayKeys)).toEqual(['m', 't']);
    expect(result.pages.find((p) => p.id === 'c1')?.layoutId).toBe('photo-1');
  });

  it('has one page per day when both brought a day back', () => {
    const start = { ...deletePage(base, 'd1') };
    const back = (id: string, item: string): Edit => (d) => ({ ...insert('op', day(id, [note(item)]))(d), removedDayKeys: [] });
    const result = sync(back('mine', 'm'), back('theirs', 't'), start);
    expect(pageIds(result)).toEqual(['op', 'theirs', 'c1', 'c2']);
    expect(itemIds(result, 'theirs')).toEqual(['t', 'm']);
  });
});

describe('lists inside an item', () => {
  const entry = (id: string, checked = false): ChecklistItem => ({ id, text: id, checked });
  const list = (items: ChecklistItem[]) => ({ ...note('list'), type: 'checklist', title: 'Pack', items }) as unknown as JournalElement;
  const withItem = (item: JournalElement) => doc(opener, page('c1', [item]));

  it('keeps ticks on different entries, and entries both added', () => {
    const start = withItem(list([entry('a'), entry('b')]));
    const result = sync(edit('list', { items: [entry('a', true), entry('b'), entry('m')] }), edit('list', { items: [entry('a'), entry('b', true), entry('t')] }), start);
    const items = find(result, 'list')?.items as ChecklistItem[];
    expect(sorted(items.map((i) => i.id))).toEqual(['a', 'b', 'm', 't']);
    expect(items.filter((i) => i.checked).map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('puts entries that no longer fit into a second list next to it', () => {
    const many = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => entry(`${prefix}${i}`));
    const start = withItem(list(many('b', 10)));
    const result = sync(edit('list', { items: [...many('b', 10), ...many('m', 2)] }), edit('list', { items: [...many('b', 10), ...many('t', 2)] }), start);
    const lists = result.pages[1].elements as unknown as { id: string; items: ChecklistItem[] }[];
    expect(lists.map((l) => l.items.length)).toEqual([ELEMENT_LIMITS.checklistItems, 2]);
    expect(new Set(lists.map((l) => l.id)).size).toBe(2);
    expect(new Set(lists.flatMap((l) => l.items.map((i) => i.id))).size).toBe(14);
  });

  it('swaps different photos of a strip, and lets the preferred side have the last free place', () => {
    const strip = (ids: string[]) => withItem({ ...photo('s'), type: 'photo-strip', attachmentIds: ids } as unknown as JournalElement);
    const photos = (d: JournalDocumentV2) => find(d, 's')?.attachmentIds;
    expect(photos(combineChapters(strip(['a', 'b', 'c']), strip(['x', 'b', 'c']), strip(['a', 'b', 'y']), 'mine'))).toEqual(['x', 'b', 'y']);
    expect(photos(combineChapters(strip(['a', 'b']), strip(['a', 'b', 'm']), strip(['a', 'b', 't']), 'mine'))).toEqual(['a', 'b', 'm']);
  });

  it('keeps crops of different photos', () => {
    const fit = (x: number) => ({ x, y: 0, zoom: 1 });
    const start = withItem({ ...photo('g'), type: 'gallery', scope: 'all', fits: { a: fit(0) } } as unknown as JournalElement);
    const result = sync(edit('g', { fits: { a: fit(0), m: fit(1) } }), edit('g', { fits: { a: fit(5) } }), start);
    expect(find(result, 'g')?.fits).toEqual({ a: fit(5), m: fit(1) });
  });
});

describe('limits', () => {
  const notes = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => note(`${prefix}${i}`));

  it('moves my items that no longer fit to a new page right behind', () => {
    const start = doc(opener, page('c1', notes('b', 30)), page('c2', []));
    const result = sync(add('c1', ...notes('m', 8)), add('c1', ...notes('t', 7)), start);
    expect(result.pages).toHaveLength(4);
    expect(result.pages[1].elements).toHaveLength(CHAPTER_LIMITS.elementsPerPage);
    expect(result.pages[2]).toMatchObject({ kind: 'custom', arrangedBy: 'user' });
    expect(result.pages[2].elements.every((e) => e.id.startsWith('m'))).toBe(true);
    expect(new Set(result.pages.flatMap((p) => p.elements.map((e) => e.id))).size).toBe(46);
    expect(fitsLimits(result)).toBe(true);
  });

  it('knows when a chapter is too full to save', () => {
    const full = doc(...Array.from({ length: CHAPTER_LIMITS.pages }, (_, i) => page(`x${i}`, [])));
    expect(fitsLimits(full)).toBe(true);
    expect(fitsLimits({ ...full, pages: [...full.pages, page('more', [])] })).toBe(false);
    expect(fitsLimits(doc(page('c', notes('n', CHAPTER_LIMITS.elementsPerPage + 1))))).toBe(false);
  });
});

describe('taking back my own step', () => {
  const undo = (before: JournalDocumentV2, after: JournalDocumentV2, now: JournalDocumentV2) => combineChapters(after, before, now, 'theirs');

  it('leaves what others did since', () => {
    const after = edit('n1', { text: 'mine' })(base);
    expect(undo(base, after, edit('n2', { text: 'theirs' })(after))).toEqual(edit('n2', { text: 'theirs' })(base));
    expect(find(undo(base, after, edit('n1', { text: 'theirs' })(after)), 'n1')?.text).toBe('theirs');
  });

  it('brings back a page I deleted and removes one I added, unless others use it', () => {
    const deleted = deletePage(base, 'd1');
    expect(undo(base, deleted, edit('n2', { text: 'x' })(deleted))).toEqual(edit('n2', { text: 'x' })(base));
    const added = insert('c1', page('mine', [note('m')]))(base);
    expect(pageIds(undo(base, added, added))).toEqual(pageIds(base));
    expect(itemIds(undo(base, added, add('mine', note('t'))(added)), 'mine')).toEqual(['m', 't']);
  });
});

describe('many random edits', () => {
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it('never duplicates an item or a page, and never loses what only one side added or changed', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const next = random(seed);
      const any = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
      const wander = (d: JournalDocumentV2, who: string) => {
        for (let step = 0; step < 5; step++) {
          const from = any(d.pages);
          const item = from.elements.length ? any(from.elements) : undefined;
          const tag = `${who}${step}`;
          const choice = Math.floor(next() * 7);
          if (choice === 0) d = add(from.id, note(tag))(d);
          else if (choice === 1 && item) d = edit(item.id, { text: tag })(d);
          else if (choice === 2 && item) d = edit(item.id, { x: Math.floor(next() * 50) })(d);
          else if (choice === 3 && item) d = drop(item.id)(d);
          else if (choice === 4 && item) d = move(item.id, from.id, any(d.pages).id, Math.floor(next() * 50))(d);
          else if (choice === 5) d = deletePage(d, from.id);
          else d = insert(from.id, page(tag, []))(d);
        }
        return d;
      };
      const mine = wander(base, 'm');
      const theirs = wander(base, 't');
      const result = combineChapters(base, mine, theirs, 'mine');
      const ids = result.pages.flatMap((p) => p.elements.map((e) => e.id));
      expect(new Set(ids).size, `seed ${seed}`).toBe(ids.length);
      expect(new Set(pageIds(result)).size, `seed ${seed}`).toBe(result.pages.length);
      const was = new Map(base.pages.flatMap((p) => p.elements).map((e) => [e.id, e as { text?: string }]));
      for (const side of [mine, theirs]) {
        for (const item of side.pages.flatMap((p) => p.elements) as { id: string; text?: string }[]) {
          if (!was.has(item.id) || was.get(item.id)!.text !== item.text) expect(ids, `seed ${seed}`).toContain(item.id);
        }
        const added = side.pages.filter((p) => !base.pages.some((b) => b.id === p.id));
        for (const p of added) expect(pageIds(result), `seed ${seed}`).toContain(p.id);
      }
    }
  });
});

describe('keeping untouched parts', () => {
  it('hands back the same pages and items where nothing changed', () => {
    const next = structuredClone(edit('n2', { text: 'x' })(base));
    const kept = reuseUnchanged(next, base);
    expect(kept).toEqual(next);
    expect(kept.pages[1]).toBe(base.pages[1]);
    expect(kept.pages[2].elements[1]).toBe(base.pages[2].elements[1]);
    expect(reuseUnchanged(structuredClone(base), base)).toBe(base);
    expect(sync(same, same)).toEqual(base);
  });
});
