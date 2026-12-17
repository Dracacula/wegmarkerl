import { describe, expect, it } from 'vitest';
import {
  MAX_ELEMENTS_PER_PAGE,
  MAX_FONT_SCALE,
  MAX_NOTE_LENGTH,
  MAX_PAGES,
  MIN_FONT_SCALE,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  STICKER_DEFAULT_ASPECTS,
  STICKER_IDS,
  countElementsByType,
  createDefaultElement,
  createEmptyJournalDocument,
  findOpenSlotOnPage,
  parseJournalDocument,
  resolveImagesForScope,
  resolveStopsForScope,
  serializeJournalDocument,
  type JournalDocumentV1,
  type JournalPageDoc,
  type JournalScopeDay,
  type JournalScopeImage,
  type JournalScopeStop,
} from './journalDocument';
import { STICKER_CATALOG, STICKER_COLOR_VARIANTS } from '@/components/book/render/elements/StickerPack';

describe('journalDocument serialization and normalization', () => {
  it('returns an empty v1 document for null, empty, or corrupted JSON', () => {
    expect(parseJournalDocument(null)).toEqual(createEmptyJournalDocument());
    expect(parseJournalDocument(undefined)).toEqual(createEmptyJournalDocument());
    expect(parseJournalDocument('')).toEqual(createEmptyJournalDocument());
    expect(parseJournalDocument('{not valid json')).toEqual(
      createEmptyJournalDocument()
    );
    expect(parseJournalDocument('[]')).toEqual(createEmptyJournalDocument());
    expect(parseJournalDocument('"hello"')).toEqual(createEmptyJournalDocument());
  });

  it('round-trips a full document cleanly through serialize and parse', () => {
    const doc: JournalDocumentV1 = {
      version: 1,
      generatedDayKeys: ['intro', 'day-1', 'day-1'],
      pages: [
        {
          id: 'p1',
          dayId: 'd1',
          dayNumber: 1,
          elements: [
            {
              id: 'm1',
              type: 'map',
              x: 8,
              y: 12,
              w: 84,
              h: 52,
              rotation: 0,
              zIndex: 1,
              style: 'taped',
            },
            {
              id: 'st1',
              type: 'stamp',
              x: 56,
              y: 56,
              w: 30,
              h: 18,
              rotation: -2,
              zIndex: 2,
              countryCode: 'AT',
            },
            {
              id: 'n1',
              type: 'note',
              x: 8,
              y: 72,
              w: 84,
              h: 20,
              rotation: 0,
              zIndex: 3,
              title: 'NOTIZEN',
              text: 'Sonniger Start in Wien.',
              fontScale: 1.15,
            },
            {
              id: 'ph1',
              type: 'photo',
              x: 12,
              y: 14,
              w: 36,
              h: 30,
              rotation: 3.5,
              zIndex: 4,
              attachmentId: 'att-1',
              caption: 'Kaffeehaus',
              frame: 'polaroid',
            },
            {
              id: 'sk1',
              type: 'sticker',
              x: 60,
              y: 10,
              w: 24,
              h: 8,
              rotation: -6,
              zIndex: 5,
              stickerId: 'washi-tape',
              colorVariant: 'kraft',
            },
          ],
        },
      ],
    };

    const json = serializeJournalDocument(doc);
    const reparsed = parseJournalDocument(json);

    expect(reparsed.version).toBe(1);
    expect(reparsed.generatedDayKeys).toEqual(['intro', 'day-1']);
    expect(reparsed.pages).toHaveLength(1);
    expect(reparsed.pages[0].elements).toHaveLength(5);
    expect(reparsed.pages[0].elements[2]).toMatchObject({
      type: 'note',
      title: 'NOTIZEN',
      text: 'Sonniger Start in Wien.',
      fontScale: 1.15,
    });
  });

  it('drops invalid elements and enforces 1/1 map & stamp, fontScale, note length, and caps', () => {
    const oversizedPages = Array.from({ length: MAX_PAGES + 5 }, (_, idx) => ({
      id: `page-${idx}`,
      elements:
        idx === 0
          ? [
              { id: 'map-1', type: 'map', x: 8, y: 10, w: 80, h: 50, rotation: 0, zIndex: 1 },
              { id: 'map-dup', type: 'map', x: 8, y: 10, w: 80, h: 50, rotation: 0, zIndex: 2 },
              { id: 'stamp-1', type: 'stamp', x: 10, y: 10, w: 30, h: 18, rotation: 540, zIndex: 3 },
              { id: 'stamp-dup', type: 'stamp', x: 10, y: 10, w: 30, h: 18, rotation: 0, zIndex: 4 },
              { id: 'bad-photo', type: 'photo', x: 10, y: 10, w: 30, h: 30, rotation: 0, zIndex: 5, attachmentId: '  ' },
              { id: 'bad-sticker', type: 'sticker', x: 10, y: 10, w: 20, h: 20, rotation: 0, zIndex: 6, stickerId: 'emoji-rocket' },
              { id: 'bad-type', type: 'video', x: 10, y: 10, w: 20, h: 20, rotation: 0, zIndex: 7 },
              {
                id: 'clamped-note',
                type: 'note',
                x: 8,
                y: 50,
                w: 80,
                h: 20,
                rotation: 0,
                zIndex: 8,
                text: 'x'.repeat(MAX_NOTE_LENGTH + 250),
                fontScale: 5.0,
              },
              {
                id: 'tiny-note',
                type: 'note',
                x: 8,
                y: 50,
                w: 80,
                h: 20,
                rotation: 0,
                zIndex: 9,
                text: 'short',
                fontScale: 0.1,
              },
            ]
          : idx === 1
            ? Array.from({ length: MAX_ELEMENTS_PER_PAGE + 10 }, (_, eIdx) => ({
                id: `n-${eIdx}`,
                type: 'note',
                x: 8,
                y: 10,
                w: 30,
                h: 15,
                rotation: 0,
                zIndex: eIdx + 1,
                text: `note ${eIdx}`,
                fontScale: 1,
              }))
            : [{ id: `dup-map-p${idx}`, type: 'map', x: 8, y: 10, w: 80, h: 50, rotation: 0, zIndex: 1 }],
    }));

    const parsed = parseJournalDocument(
      JSON.stringify({ version: 1, generatedDayKeys: ['intro'], pages: oversizedPages })
    );

    expect(parsed.pages).toHaveLength(MAX_PAGES);
    expect(countElementsByType(parsed, 'map')).toBe(1);
    expect(countElementsByType(parsed, 'stamp')).toBe(1);
    expect(parsed.pages[0].elements.map((e) => e.id)).toEqual([
      'map-1',
      'stamp-1',
      'clamped-note',
      'tiny-note',
    ]);
    expect(parsed.pages[0].elements[1].rotation).toBe(180);

    const bigNote = parsed.pages[0].elements[2];
    expect(bigNote.type).toBe('note');
    if (bigNote.type === 'note') {
      expect(bigNote.text).toHaveLength(MAX_NOTE_LENGTH);
      expect(bigNote.fontScale).toBe(MAX_FONT_SCALE);
    }

    const tinyNote = parsed.pages[0].elements[3];
    if (tinyNote.type === 'note') {
      expect(tinyNote.fontScale).toBe(MIN_FONT_SCALE);
    }

    expect(parsed.pages[1].elements).toHaveLength(MAX_ELEMENTS_PER_PAGE);
  });
});

describe('countElementsByType', () => {
  it('counts element types across all pages', () => {
    const doc: JournalDocumentV1 = {
      version: 1,
      generatedDayKeys: [],
      pages: [
        {
          id: 'p1',
          elements: [
            { id: '1', type: 'map', x: 8, y: 10, w: 80, h: 50, rotation: 0, zIndex: 1 },
            { id: '2', type: 'note', x: 8, y: 65, w: 80, h: 20, rotation: 0, zIndex: 2, text: '', fontScale: 1 },
          ],
        },
        {
          id: 'p2',
          elements: [
            { id: '3', type: 'note', x: 8, y: 10, w: 80, h: 20, rotation: 0, zIndex: 1, text: '', fontScale: 1 },
          ],
        },
      ],
    };

    expect(countElementsByType(doc, 'map')).toBe(1);
    expect(countElementsByType(doc, 'stamp')).toBe(0);
    expect(countElementsByType(doc, 'note')).toBe(2);
  });
});

describe('findOpenSlotOnPage and createDefaultElement', () => {
  it('places new elements in open space instead of blindly stacking on top', () => {
    const page: JournalPageDoc = {
      id: 'p1',
      dayId: 'day-2',
      dayNumber: 2,
      elements: [
        {
          id: 'existing-top',
          type: 'map',
          x: 8,
          y: 10,
          w: 84,
          h: 52,
          rotation: 0,
          zIndex: 4,
        },
      ],
    };

    const note = createDefaultElement('note', page, { text: 'Evening walk' });
    expect(note.zIndex).toBe(5);
    // Must land below y = 10 + 52 + 2 = 64 so it doesn't overlap the map
    expect(note.y).toBeGreaterThanOrEqual(64);
    expect(note.y + note.h).toBeLessThanOrEqual(94);
    expect(note.fontScale).toBe(1);
    expect(note.text).toBe('Evening walk');
  });

  it('respects preferred drop position when clear, and falls back to open slot if occupied', () => {
    const page: JournalPageDoc = {
      id: 'p1',
      elements: [
        {
          id: 'blk',
          type: 'photo',
          x: 10,
          y: 10,
          w: 36,
          h: 30,
          rotation: 0,
          zIndex: 1,
          attachmentId: 'a1',
          frame: 'polaroid',
        },
      ],
    };

    const clearSlot = findOpenSlotOnPage(page, 30, 20, {
      preferredX: 55,
      preferredY: 50,
    });
    expect(clearSlot).toEqual({ x: 55, y: 50 });

    const occupiedFallback = findOpenSlotOnPage(page, 30, 20, {
      preferredX: 12,
      preferredY: 12,
    });
    expect(occupiedFallback.x >= 48 || occupiedFallback.y >= 42).toBe(true);
  });

  it('cascades gently when the page is full rather than stacking identically', () => {
    const page: JournalPageDoc = {
      id: 'p1',
      elements: [
        {
          id: 'full',
          type: 'map',
          x: 4,
          y: 4,
          w: 92,
          h: 88,
          rotation: 0,
          zIndex: 1,
        },
      ],
    };

    const slot1 = findOpenSlotOnPage(page, 30, 20);
    page.elements.push({
      id: 'p2',
      type: 'note',
      x: slot1.x,
      y: slot1.y,
      w: 30,
      h: 20,
      rotation: 0,
      zIndex: 2,
      text: '',
      fontScale: 1,
    });
    const slot2 = findOpenSlotOnPage(page, 30, 20);

    expect(slot1.x !== slot2.x || slot1.y !== slot2.y).toBe(true);
  });

  it('inherits page day scope for stops/gallery and preserves SVG sticker natural aspect', () => {
    const dayPage: JournalPageDoc = {
      id: 'p-day2',
      dayId: 'd2',
      dayNumber: 2,
      elements: [],
    };
    const stops = createDefaultElement('stops', dayPage);
    expect(stops.scope).toBe('day');
    expect(stops.dayId).toBe('d2');
    expect(stops.dayNumber).toBe(2);

    const blankPage: JournalPageDoc = { id: 'p-blank', elements: [] };
    const gallery = createDefaultElement('gallery', blankPage);
    expect(gallery.scope).toBe('all');
    expect(gallery.dayId).toBeNull();

    const tape = createDefaultElement('sticker', blankPage, {
      stickerId: 'washi-tape',
    });
    const renderedPixelAspect =
      ((tape.w / 100) * PAGE_WIDTH) / ((tape.h / 100) * PAGE_HEIGHT);
    expect(renderedPixelAspect).toBeCloseTo(
      STICKER_DEFAULT_ASPECTS['washi-tape'],
      1
    );
  });
});

describe('resolveStopsForScope and resolveImagesForScope', () => {
  const multiDays: JournalScopeDay[] = [
    { id: 'd-out', dayNumber: 0, kind: 'Outbound', date: '2026-07-01' },
    { id: 'd-1', dayNumber: 1, kind: 'Day', date: '2026-07-01' },
    { id: 'd-2', dayNumber: 2, kind: 'Day', date: '2026-07-02' },
    { id: 'd-3', dayNumber: 3, kind: 'Day', date: '2026-07-03' },
    { id: 'd-ret', dayNumber: 4, kind: 'Return', date: '2026-07-03' },
  ];

  const stops: JournalScopeStop[] = [
    { stopId: 's-out', dayId: 'd-out', dayNumber: 0, title: 'Airport Train' },
    { stopId: 's-1', dayId: 'd-1', dayNumber: 1, title: 'Old Town Walk' },
    { stopId: 's-2', dayId: 'd-2', dayNumber: 2, title: 'Mountain Cable Car' },
    { stopId: 's-3', dayId: 'd-3', dayNumber: 3, title: 'Lakeside Lunch' },
    { stopId: 's-ret', dayId: 'd-ret', dayNumber: 4, title: 'Nightjet Home' },
  ];

  const images: JournalScopeImage[] = [
    { id: 'img-trip', label: 'Cover', ownerType: 'Trip', ownerId: 't1', dayId: null },
    { id: 'img-out', label: 'Boarding', ownerType: 'Stop', ownerId: 's-out', dayId: 'd-out' },
    { id: 'img-1', label: 'Plaza', ownerType: 'Day', ownerId: 'd-1', dayId: 'd-1' },
    { id: 'img-2', label: 'Summit', ownerType: 'Day', ownerId: 'd-2', dayId: null },
    { id: 'img-3', label: 'Lake', ownerType: 'Stop', ownerId: 's-3', dayId: 'd-3' },
    { id: 'img-ret', label: 'Window', ownerType: 'Day', ownerId: 'd-ret', dayId: 'd-ret' },
  ];

  it('returns all stops and images when scope is "all"', () => {
    expect(resolveStopsForScope(stops, multiDays, 'all', null)).toHaveLength(5);
    expect(resolveImagesForScope(images, multiDays, 'all', null)).toHaveLength(6);
  });

  it('folds Outbound into Day 1 and Return into the last Day', () => {
    const day1Stops = resolveStopsForScope(stops, multiDays, 'day', 'd-1');
    expect(day1Stops.map((s) => s.stopId)).toEqual(['s-out', 's-1']);

    const day1Images = resolveImagesForScope(images, multiDays, 'day', 'd-1');
    expect(day1Images.map((i) => i.id)).toEqual(['img-out', 'img-1']);

    const day2Stops = resolveStopsForScope(stops, multiDays, 'day', 'd-2');
    expect(day2Stops.map((s) => s.stopId)).toEqual(['s-2']);

    // Also verifies ownerType === 'Day' + ownerId fallback when dayId is null
    const day2Images = resolveImagesForScope(images, multiDays, 'day', 'd-2');
    expect(day2Images.map((i) => i.id)).toEqual(['img-2']);

    const day3Stops = resolveStopsForScope(stops, multiDays, 'day', 'd-3');
    expect(day3Stops.map((s) => s.stopId)).toEqual(['s-3', 's-ret']);

    const day3Images = resolveImagesForScope(images, multiDays, 'day', 'd-3');
    expect(day3Images.map((i) => i.id)).toEqual(['img-3', 'img-ret']);
  });

  it('folds both Outbound and Return into Day 1 on a single-day trip', () => {
    const singleDayTrip: JournalScopeDay[] = [
      { id: 'd-out', dayNumber: 0, kind: 'Outbound' },
      { id: 'd-1', dayNumber: 1, kind: 'Day' },
      { id: 'd-ret', dayNumber: 2, kind: 'Return' },
    ];
    const singleStops: JournalScopeStop[] = [
      { stopId: 'a', dayId: 'd-out', title: 'Train out' },
      { stopId: 'b', dayId: 'd-1', title: 'Museum' },
      { stopId: 'c', dayId: 'd-ret', title: 'Train back' },
    ];

    const resolved = resolveStopsForScope(singleStops, singleDayTrip, 'day', 'd-1');
    expect(resolved.map((s) => s.stopId)).toEqual(['a', 'b', 'c']);
  });

  it('keeps explicit Outbound or Return selection focused on that day only', () => {
    const outOnly = resolveStopsForScope(stops, multiDays, 'day', 'd-out');
    expect(outOnly.map((s) => s.stopId)).toEqual(['s-out']);

    const retOnly = resolveImagesForScope(images, multiDays, 'day', 'd-ret');
    expect(retOnly.map((i) => i.id)).toEqual(['img-ret']);
  });

  it('returns empty arrays when scope is "day" with no dayId or dayNumber', () => {
    expect(resolveStopsForScope(stops, multiDays, 'day', null)).toEqual([]);
    expect(resolveImagesForScope(images, multiDays, 'day', undefined)).toEqual([]);
  });
});

describe('StickerPack catalog integrity', () => {
  it('exposes all 19 bespoke stickers with valid categories and color variants', () => {
    expect(STICKER_CATALOG).toHaveLength(19);
    expect(STICKER_CATALOG.map((item) => item.id)).toEqual([...STICKER_IDS]);

    const tapeCount = STICKER_CATALOG.filter((i) => i.category === 'tape').length;
    const travelCount = STICKER_CATALOG.filter((i) => i.category === 'travel').length;
    expect(tapeCount).toBe(7);
    expect(travelCount).toBe(12);

    for (const item of STICKER_CATALOG) {
      expect(item.defaultAspect).toBeGreaterThan(0);
      expect(STICKER_COLOR_VARIANTS[item.defaultColorVariant]).toBeDefined();
      expect(STICKER_COLOR_VARIANTS[item.defaultColorVariant].cssColor).toMatch(
        /^var\(--/
      );
    }
  });
});
