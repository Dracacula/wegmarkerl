import { describe, expect, it } from 'vitest';
import { BOOK_DECOR_TYPES, BOOK_SCOPE_ID, CROSS_DOCUMENT_TYPES } from './bookScope';
import type { JournalDocumentV2, JournalElement } from './chapterTypes';
import { mayLandIn, moveElementAcross } from './crossDocument';

const TRIP_A = 'trip-a';
const TRIP_B = 'trip-b';

const el = (id: string, type: string, zIndex = 1): JournalElement => ({ id, type, x: 10, y: 10, w: 10, h: 10, rotation: 0, zIndex, stickerId: 'sunburst' }) as unknown as JournalElement;
const doc = (pageId: string, elements: JournalElement[]): JournalDocumentV2 => ({
  version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [],
  pages: [{ id: pageId, kind: 'custom', arrangedBy: 'user', elements }],
});

describe('which elements may cross between the book and a chapter', () => {
  it('a sticker moves both ways, never between two chapters', () => {
    expect(mayLandIn('sticker', TRIP_A, BOOK_SCOPE_ID)).toBe(true);
    expect(mayLandIn('sticker', BOOK_SCOPE_ID, TRIP_A)).toBe(true);
    expect(mayLandIn('sticker', TRIP_A, TRIP_B)).toBe(false);
    expect(mayLandIn('sticker', TRIP_A, TRIP_A)).toBe(true);
  });

  it.each(['map', 'stamp', 'stops', 'photo', 'gallery', 'photo-strip', 'weather', 'stats', 'location-pin', 'ticket', 'divider', 'note'])(
    'a %s never changes document',
    (type) => {
      expect(mayLandIn(type, TRIP_A, BOOK_SCOPE_ID)).toBe(false);
      expect(mayLandIn(type, BOOK_SCOPE_ID, TRIP_A)).toBe(false);
    }
  );

  it('everything allowed to cross is something the book document holds', () => {
    for (const type of CROSS_DOCUMENT_TYPES) expect(BOOK_DECOR_TYPES).toContain(type);
  });
});

describe('moveElementAcross', () => {
  it('takes the element off one page and puts it on top of the other in one step', () => {
    const from = doc('d1', [el('s1', 'sticker'), el('keep', 'sticker')]);
    const to = doc('contents', [el('old', 'sticker', 4)]);

    const moved = moveElementAcross(from, 'd1', 's1', to, 'contents', { x: 40, y: 30, w: 10, h: 10 })!;

    expect(moved.from.pages[0].elements.map((e) => e.id)).toEqual(['keep']);
    const arrived = moved.to.pages[0].elements.find((e) => e.id === 's1')!;
    expect(arrived).toMatchObject({ x: 40, y: 30, zIndex: 5 });
  });

  it('the element arrives free of the layout slot it filled before', () => {
    const slotted = { ...el('s1', 'sticker'), slotId: 'w1' } as JournalElement;
    const moved = moveElementAcross(doc('d1', [slotted]), 'd1', 's1', doc('contents', []), 'contents', { x: 5, y: 5, w: 10, h: 10 })!;
    expect(moved.to.pages[0].elements[0]).not.toHaveProperty('slotId');
  });

  it('a full target page refuses, so nothing leaves the origin', () => {
    const full = doc('contents', Array.from({ length: 40 }, (_, i) => el(`f${i}`, 'sticker')));
    expect(moveElementAcross(doc('d1', [el('s1', 'sticker')]), 'd1', 's1', full, 'contents', { x: 1, y: 1, w: 10, h: 10 })).toBeNull();
  });

  it('an element or page that is not there refuses', () => {
    const to = doc('contents', []);
    expect(moveElementAcross(doc('d1', []), 'd1', 'ghost', to, 'contents', { x: 1, y: 1, w: 5, h: 5 })).toBeNull();
    expect(moveElementAcross(doc('d1', [el('s1', 'sticker')]), 'd1', 's1', to, 'nowhere', { x: 1, y: 1, w: 5, h: 5 })).toBeNull();
  });
});
