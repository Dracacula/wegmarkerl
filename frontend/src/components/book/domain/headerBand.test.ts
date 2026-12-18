import { describe, expect, it } from 'vitest';
import { PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H } from '../config/stage';
import { findLayout } from './catalog';
import { clearHeaderBand } from './headerBand';
import { parseChapterDocument, serializeChapterDocument } from './chapterDocument';
import { doc, note, page, photo } from './fixtures.testutil';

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
