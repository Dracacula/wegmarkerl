import { describe, expect, it } from 'vitest';
import { CHAPTER_LIMITS } from '../config/stage';
import { doc, note, page } from './fixtures.testutil';
import { addPage, canAddPage, deletePage, removedDays, restoreDayPage, setFillMode } from './pageOps';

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
