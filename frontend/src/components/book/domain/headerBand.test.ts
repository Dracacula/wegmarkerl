import { describe, expect, it } from 'vitest';
import { PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H } from '../config/stage';
import { findLayout } from './catalog';
import { clearHeaderBand, clearHeaderBands } from './headerBand';
import { parseChapterDocument, serializeChapterDocument } from './chapterDocument';
import { doc, note, page, photo } from './fixtures.testutil';
import { commitElement, commitPageElements, reparent } from './reparent';
import { addElementToPage, placeElementAt } from './trayItems';

const DAY_BAND_BOTTOM = ((PAGE_CHROME.headerY + PAGE_CHROME.headerH) / PAGE_H) * 100;
const OPENER_BAND_BOTTOM = findLayout('opener.v1')!.slots.find((slot) => slot.id === 'map')!.y;

const dayPage = (elements: ReturnType<typeof note>[], extra = {}) => page('p', elements, { kind: 'day', dayId: 'd1', arrangedBy: 'user', ...extra });

describe('clearHeaderBand', () => {
  it('moves the top of a content block in the day header band down to the band and keeps its bottom edge', () => {
    const [moved] = clearHeaderBand(dayPage([note('n', { x: 8, y: 10, w: 84, h: 52 })])).elements;
    expect(moved.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(moved.y + moved.h).toBeCloseTo(62, 2);
    expect([moved.x, moved.w]).toEqual([8, 84]);
  });

  it('shifts a block with little room under the band instead of squeezing it away', () => {
    const [moved] = clearHeaderBand(dayPage([note('n', { x: 8, y: 6, w: 50, h: 9 })])).elements;
    expect(moved.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(moved.h).toBe(9);
  });

  it('leaves what already starts below the band, decor, and the weather beside the header alone', () => {
    const elements = [
      photo('below', { y: DAY_BAND_BOTTOM + 1 }),
      { ...note('sticker', { x: 20, y: 5 }), type: 'sticker' },
      { ...note('weather', { x: 70, y: 3, w: 22, h: 10 }), type: 'weather' },
      note('beside', { x: 72, y: 5, w: 20, h: 8 }),
    ] as ReturnType<typeof note>[];
    expect(clearHeaderBand(dayPage(elements)).elements).toEqual(elements);
  });

  it('clears the title slot of a free-form opener', () => {
    const [moved] = clearHeaderBand(page('o', [photo('map', { x: 8, y: 12, w: 84, h: 52 })], { kind: 'opener' })).elements;
    expect(moved.y).toBeCloseTo(OPENER_BAND_BOTTOM, 2);
    expect(moved.y + moved.h).toBeCloseTo(64, 2);
  });

  it('leaves pages with a layout, and custom pages, to their own geometry', () => {
    const laid = dayPage([note('n', { y: 6 })], { layoutId: 'big-photo.v1' });
    const custom = page('c', [note('n', { y: 6 })]);
    expect(clearHeaderBand(laid)).toBe(laid);
    expect(clearHeaderBand(custom)).toBe(custom);
  });

  it('is applied when a chapter is parsed and is stable through a save', () => {
    const json = JSON.stringify(doc(dayPage([note('n', { x: 8, y: 10, w: 84, h: 52 })])));
    const parsed = parseChapterDocument(json);
    expect(parsed.pages[0].elements[0].y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(parseChapterDocument(serializeChapterDocument(parsed))).toEqual(parsed);
  });
});

describe('the band of an upcoming day', () => {
  const beside = () => dayPage([note('n', { x: 72, y: 8, w: 20, h: 30 })]);

  it('is as wide as the upcoming header, which also holds the pencil mark', () => {
    expect(clearHeaderBand(beside())).toEqual(beside());
    const [moved] = clearHeaderBand(beside(), true).elements;
    expect(moved.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
  });

  it('is applied per page of a chapter by its own day state, and the unchanged chapter stays the same object', () => {
    const d = doc({ ...beside(), id: 'a', dayId: 'arrived' }, { ...beside(), id: 'b', dayId: 'later' });
    const out = clearHeaderBands(d, (p) => p.dayId === 'later');
    expect(out.pages[0].elements[0].y).toBe(8);
    expect(out.pages[1].elements[0].y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(clearHeaderBands(out, (p) => p.dayId === 'later')).toBe(out);
  });
});

describe('the band stays clear while the user edits (design mode)', () => {
  const stored = (extra = {}) => doc(dayPage([note('n', { x: 8, y: 30, w: 84, h: 30 })], extra));
  const only = (d: ReturnType<typeof doc>, pageId = 'p') => d.pages.find((p) => p.id === pageId)!.elements;

  it('a drop from the tray into the band lands at the band bottom', () => {
    const dropped = placeElementAt(note('new', { w: 40, h: 12 }), { x: 10, y: 5 });
    const out = addElementToPage(stored(), 'p', dropped);
    expect(only(out).find((e) => e.id === 'new')!.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
  });

  it('a move into the band clamps to the band bottom and keeps the size', () => {
    const out = reparent(stored(), 'n', 'p', 'p', { x: 8, y: 6, w: 84, h: 30 });
    const moved = only(out)[0];
    expect(moved.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(moved.h).toBeLessThanOrEqual(30);
  });

  it('a move onto another page of the same chapter clamps there', () => {
    const d = doc(dayPage([note('n', { y: 40 })]), { ...dayPage([]), id: 'q' });
    const out = reparent(d, 'n', 'p', 'q', { x: 8, y: 6, w: 40, h: 20 });
    expect(only(out, 'q')[0].y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
  });

  it('a resize whose top enters the band clamps the top', () => {
    const el = only(stored())[0];
    const out = commitElement(stored(), 'p', { ...el, y: 6, h: el.y + el.h - 6 });
    const resized = only(out)[0];
    expect(resized.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
    expect(resized.y + resized.h).toBeCloseTo(el.y + el.h, 2);
  });

  it('a nudge into the band clamps', () => {
    const el = { ...only(stored())[0], y: DAY_BAND_BOTTOM - 1 };
    expect(only(commitPageElements(stored(), 'p', [el]))[0].y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
  });

  it('does not clamp stickers, stamps, dividers or weather', () => {
    for (const type of ['sticker', 'stamp', 'divider', 'weather']) {
      const el = { ...note('x', { x: 20, y: 5, w: 20, h: 6 }), type } as ReturnType<typeof note>;
      expect(only(commitElement(doc(dayPage([el])), 'p', { ...el, y: 6 }))[0].y).toBe(6);
    }
  });

  it('does not clamp on a page with a layout', () => {
    const d = stored({ layoutId: 'big-photo.v1' });
    const out = commitElement(d, 'p', { ...only(d)[0], y: 6 });
    expect(only(out)[0].y).toBe(6);
  });

  it('clamps an opener without a layout the same way', () => {
    const d = doc(page('o', [photo('m', { x: 8, y: 70, w: 84, h: 20 })], { kind: 'opener', arrangedBy: 'user' }));
    const out = commitElement(d, 'o', { ...only(d, 'o')[0], y: 8 });
    expect(only(out, 'o')[0].y).toBeCloseTo(OPENER_BAND_BOTTOM, 2);
  });

  it('is stable on reload: parsing the saved document changes nothing', () => {
    const out = reparent(stored(), 'n', 'p', 'p', { x: 8, y: 6, w: 84, h: 30 });
    const [saved] = only(out);
    const [reloaded] = only(parseChapterDocument(serializeChapterDocument(out)));
    expect([reloaded.x, reloaded.y, reloaded.w, reloaded.h]).toEqual([saved.x, saved.y, saved.w, saved.h]);
    expect(saved.y).toBeCloseTo(DAY_BAND_BOTTOM, 2);
  });
});
