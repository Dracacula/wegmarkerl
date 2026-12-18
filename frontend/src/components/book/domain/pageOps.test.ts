import { describe, expect, it } from 'vitest';
import { CHAPTER_LIMITS } from '../config/stage';
import type { JournalElement } from './chapterTypes';
import { doc, note, page, photo } from './fixtures.testutil';
import { addPage, arrangePageAgain, canAddPage, canArrangeAgain, deletePage, duplicatePage, movePage, pageContents, removedDays, restoreDayPage, setFillMode } from './pageOps';

const D1 = 'day-1';
const D2 = 'day-2';
const D3 = 'day-3';
const D4 = 'day-4';
const DAYS = [D1, D2, D3, D4].map((dayId, i) => ({ dayId, dayNumber: i + 1 }));

const opener = page('op', [], { kind: 'opener' });
const day = (id: string, dayId: string, extra = {}) => page(id, [note(`${id}-n`)], { kind: 'day', dayId, dayNumber: Number(dayId.slice(-1)), ...extra });
const ids = (d: { pages: { id: string }[] }) => d.pages.map((p) => p.id);

describe('deletePage', () => {
  it('on a day page records the day in removedDayKeys', () => {
    const next = deletePage(doc(opener, day('p1', D1), day('p2', D2)), 'p1');
    expect(ids(next)).toEqual(['op', 'p2']);
    expect(next.removedDayKeys).toEqual([D1]);
  });

  it('on a custom page removes it and records nothing', () => {
    const next = deletePage(doc(opener, day('p1', D1), page('c1', [])), 'c1');
    expect(ids(next)).toEqual(['op', 'p1']);
    expect(next.removedDayKeys).toEqual([]);
  });

  it('keeps the chapter opener and ignores an unknown page', () => {
    const before = doc(opener, day('p1', D1));
    expect(deletePage(before, 'op')).toBe(before);
    expect(deletePage(before, 'nope')).toBe(before);
  });

  it('does not list a day twice', () => {
    const before = { ...doc(opener, day('p1', D1)), removedDayKeys: [D1] };
    expect(deletePage(before, 'p1').removedDayKeys).toEqual([D1]);
  });
});

describe('restoreDayPage', () => {
  const removed = (...keys: string[]) => ({ ...doc(opener, day('p1', D1), day('p4', D4)), removedDayKeys: keys, generatedDayKeys: [D1, D2, D3, D4] });

  it('reinserts in day order and clears the key', () => {
    const next = restoreDayPage(removed(D2, D3), D3, DAYS);
    expect(next.pages.map((p) => p.dayId ?? p.kind)).toEqual(['opener', D1, D3, D4]);
    expect(next.removedDayKeys).toEqual([D2]);
  });

  it('inserts an empty auto page and leaves the day to be filled by the server', () => {
    const next = restoreDayPage(removed(D2), D2, DAYS);
    const restored = next.pages.find((p) => p.dayId === D2)!;
    expect(restored).toMatchObject({ kind: 'day', dayNumber: 2, arrangedBy: 'auto', elements: [] });
    expect(restored.layoutId ?? null).toBeNull();
    expect(next.generatedDayKeys).toEqual([D1, D3, D4]);
  });

  it('goes behind the custom pages of the previous day, not between them', () => {
    const withCustom = { ...doc(opener, day('p1', D1), page('c1', []), day('p4', D4)), removedDayKeys: [D2], generatedDayKeys: [D2] };
    expect(ids(restoreDayPage(withCustom, D2, DAYS))).toEqual(['op', 'p1', 'c1', expect.any(String), 'p4']);
  });

  it('never lands in front of the opener, even when the opener is not first', () => {
    const crooked = { ...doc(day('p2', D2), opener), removedDayKeys: [D1] };
    const ordered = restoreDayPage(crooked, D1, DAYS).pages.map((p) => p.dayId ?? p.kind);
    expect(ordered.indexOf(D1)).toBeGreaterThan(ordered.indexOf('opener'));
  });

  it('comes first behind the opener when no earlier day is in the book', () => {
    const first = { ...doc(opener, day('p2', D2)), removedDayKeys: [D1] };
    expect(restoreDayPage(first, D1, DAYS).pages.map((p) => p.dayId ?? p.kind)).toEqual(['opener', D1, D2]);
  });

  it('ignores a day that was not removed', () => {
    const before = removed(D2);
    expect(restoreDayPage(before, D3, DAYS)).toBe(before);
  });

  it('only drops the key when the day already has a page', () => {
    const before = { ...doc(opener, day('p1', D1)), removedDayKeys: [D1] };
    const next = restoreDayPage(before, D1, DAYS);
    expect(ids(next)).toEqual(['op', 'p1']);
    expect(next.removedDayKeys).toEqual([]);
  });

  it('is refused at the page limit', () => {
    const full = { ...removed(D2), pages: Array.from({ length: CHAPTER_LIMITS.pages }, (_, i) => page(`f${i}`, [])) };
    expect(restoreDayPage(full, D2, DAYS)).toBe(full);
  });
});

describe('removedDays', () => {
  it('lists removed days that still exist in the trip, in day order', () => {
    const before = { ...doc(opener), removedDayKeys: [D3, 'gone', D1] };
    expect(removedDays(before, DAYS).map((d) => d.dayId)).toEqual([D1, D3]);
  });
});

describe('addPage', () => {
  const base = doc(opener, day('p1', D1), day('p2', D2));

  it('inserts a blank custom page behind the given page, arranged by the user', () => {
    const next = addPage(base, 'p1', 'custom', undefined, 'new');
    expect(ids(next)).toEqual(['op', 'p1', 'new', 'p2']);
    expect(next.pages[2]).toMatchObject({ kind: 'custom', arrangedBy: 'user', elements: [] });
    expect(next.pages[2].layoutId ?? null).toBeNull();
  });

  it('applies the chosen layout to the new page', () => {
    const next = addPage(base, 'p2', 'custom', 'photo-note.v1', 'new');
    expect(ids(next)).toEqual(['op', 'p1', 'p2', 'new']);
    expect(next.pages[3]).toMatchObject({ layoutId: 'photo-note.v1', arrangedBy: 'user' });
  });

  it('is refused at 120 pages', () => {
    const full = doc(...Array.from({ length: CHAPTER_LIMITS.pages }, (_, i) => page(`f${i}`, [])));
    expect(canAddPage(full)).toBe(false);
    expect(addPage(full, 'f0', 'custom')).toBe(full);
    expect(canAddPage(doc(...full.pages.slice(1)))).toBe(true);
  });

  it('ignores an unknown anchor page', () => {
    expect(addPage(base, 'nope', 'custom')).toBe(base);
  });
});

describe('setFillMode', () => {
  it('leaves pages untouched', () => {
    const before = doc(opener, day('p1', D1), page('c1', [note('x')], { arrangedBy: 'user' }));
    const next = setFillMode(before, 'manual');
    expect(next.fillMode).toBe('manual');
    expect(next.pages).toBe(before.pages);
    expect(next.removedDayKeys).toBe(before.removedDayKeys);
  });

  it('returns the same document for the current mode', () => {
    const before = doc(opener);
    expect(setFillMode(before, 'autopilot')).toBe(before);
  });
});

describe('duplicatePage', () => {
  const source = page('c1', [note('n1'), photo('ph1')], { layoutId: 'photo-note.v1', arrangedBy: 'user' });

  it('puts a custom copy right behind the page with new element ids', () => {
    const next = duplicatePage(doc(opener, source, day('p1', D1)), 'c1', 'copy');
    expect(ids(next)).toEqual(['op', 'c1', 'copy', 'p1']);
    const copy = next.pages[2];
    expect(copy).toMatchObject({ kind: 'custom', layoutId: 'photo-note.v1', arrangedBy: 'user' });
    expect(copy.elements.map((el) => el.type)).toEqual(['note', 'photo']);
    expect(copy.elements.map((el) => el.id)).not.toContain('n1');
    expect(copy.elements.map((el) => el.id)).not.toContain('ph1');
    expect(new Set(copy.elements.map((el) => el.id)).size).toBe(2);
    expect(next.pages[1].elements.map((el) => el.id)).toEqual(['n1', 'ph1']);
  });

  it('copies a day page as a custom page without the day link or the manual position', () => {
    const before = doc(opener, day('p1', D1, { manuallyPositioned: true }));
    const copy = duplicatePage(before, 'p1', 'copy').pages[2];
    expect(copy.kind).toBe('custom');
    expect(copy.dayId).toBeUndefined();
    expect(copy.dayNumber).toBeUndefined();
    expect(copy.manuallyPositioned).toBeUndefined();
    expect(copy.arrangedBy).toBe('user');
    expect(copy.elements[0]).toMatchObject({ type: 'note', text: '  keep\r\n  me  ' });
  });

  it('gives the copy its own slot assignment, nothing shared by reference', () => {
    const before = doc(opener, source);
    const next = duplicatePage(before, 'c1', 'copy');
    expect(next.pages[2].elements[0]).not.toBe(before.pages[1].elements[0]);
  });

  it('leaves out the map and the stamp, which the chapter keeps once per day and country', () => {
    const map = { id: 'm1', type: 'map', dayId: D1, style: 'taped', x: 5, y: 5, w: 40, h: 30, rotation: 0, zIndex: 1 } as JournalElement;
    const stamp = { id: 's1', type: 'stamp', countryCode: 'PT', x: 50, y: 5, w: 20, h: 20, rotation: 0, zIndex: 2 } as JournalElement;
    const before = doc(opener, page('c2', [map, note('n1'), stamp, photo('ph1')], { layoutId: 'photo-note.v1', arrangedBy: 'user' }));
    const copy = duplicatePage(before, 'c2', 'copy').pages[2];
    expect(copy.elements.map((el) => el.type)).toEqual(['note', 'photo']);
    expect(before.pages[1].elements.map((el) => el.type)).toEqual(['map', 'note', 'stamp', 'photo']);
  });

  it('is refused for the opener, an unknown page and at 120 pages', () => {
    const before = doc(opener, source);
    expect(duplicatePage(before, 'op')).toBe(before);
    expect(duplicatePage(before, 'nope')).toBe(before);
    const full = doc(...Array.from({ length: CHAPTER_LIMITS.pages }, (_, i) => page(`f${i}`, [])));
    expect(duplicatePage(full, 'f0')).toBe(full);
  });
});

describe('movePage', () => {
  const book = () => doc(opener, day('p1', D1), day('p2', D2), page('c1', []), day('p3', D3));

  it('swaps with the page before and marks it as placed by hand', () => {
    const next = movePage(book(), 'p2', -1);
    expect(ids(next)).toEqual(['op', 'p2', 'p1', 'c1', 'p3']);
    expect(next.pages[1].manuallyPositioned).toBe(true);
    expect(next.pages[2].manuallyPositioned).toBeUndefined();
  });

  it('swaps with the page after', () => {
    expect(ids(movePage(book(), 'p2', 1))).toEqual(['op', 'p1', 'c1', 'p2', 'p3']);
    expect(movePage(book(), 'p2', 1).pages[3].manuallyPositioned).toBe(true);
  });

  it('never moves the opener, and nothing moves in front of it', () => {
    const before = book();
    expect(movePage(before, 'op', 1)).toBe(before);
    expect(movePage(before, 'p1', -1)).toBe(before);
  });

  it('stops at the end of the chapter and ignores an unknown page', () => {
    const before = book();
    expect(movePage(before, 'p3', 1)).toBe(before);
    expect(movePage(before, 'nope', 1)).toBe(before);
  });
});

describe('arrangePageAgain', () => {
  const arranged = (extra = {}) => page('p1', [photo('ph1'), note('n1')], { kind: 'day', dayId: D1, dayNumber: 1, arrangedBy: 'user', layoutId: 'blank.v1', ...extra });

  it('puts the elements into the layout and hands the page back to the autopilot', () => {
    const next = arrangePageAgain(doc(opener, arranged()), 'p1', 'photo-note.v1');
    expect(next.pages[1]).toMatchObject({ arrangedBy: 'auto', layoutId: 'photo-note.v1' });
    expect(next.pages[1].elements.map((el) => el.id)).toEqual(['ph1', 'n1']);
    expect(next.pages[1].elements.every((el) => el.slotId)).toBe(true);
  });

  it('keeps every element', () => {
    const next = arrangePageAgain(doc(opener, arranged()), 'p1', 'photo-note.v1');
    expect(next.pages[1].elements).toHaveLength(2);
  });

  it('only applies to a day page the user arranged', () => {
    const auto = doc(opener, arranged({ arrangedBy: 'auto' }));
    expect(arrangePageAgain(auto, 'p1', 'photo-note.v1')).toBe(auto);
    const custom = doc(opener, arranged({ kind: 'custom' }));
    expect(arrangePageAgain(custom, 'p1', 'photo-note.v1')).toBe(custom);
  });

  it('is refused while the chapter fills by hand, and for an unknown layout', () => {
    const manual = { ...doc(opener, arranged()), fillMode: 'manual' as const };
    expect(canArrangeAgain(manual, manual.pages[1])).toBe(false);
    expect(arrangePageAgain(manual, 'p1', 'photo-note.v1')).toBe(manual);
    const auto = doc(opener, arranged());
    expect(canArrangeAgain(auto, auto.pages[1])).toBe(true);
    expect(arrangePageAgain(auto, 'p1', 'no-such-layout')).toBe(auto);
  });
});

describe('pageContents', () => {
  it('counts what the user placed by type', () => {
    const p = page('p', [note('a'), note('b'), photo('c')], { kind: 'day', dayId: D1 });
    expect(pageContents(p)).toEqual({ note: 2, photo: 1 });
  });

  it('is empty for an empty page', () => {
    expect(pageContents(page('p', []))).toEqual({});
  });
});
