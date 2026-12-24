import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isUpcoming,
  markUserArranged,
  parseChapterDocument,
  serializeChapterDocument,
  type JournalPageDocV2,
} from './chapterDocument';

const DAY_A = '11111111-1111-4111-8111-111111111111';
const DAY_B = '22222222-2222-4222-8222-222222222222';

const noteEl = (extra: Record<string, unknown> = {}) => ({
  id: 'n1',
  type: 'note',
  x: 10,
  y: 20,
  w: 40,
  h: 20,
  rotation: 0,
  zIndex: 1,
  fontScale: 1,
  text: 'hello',
  ...extra,
});

describe('parseChapterDocument', () => {
  afterEach(() => vi.useRealTimers());

  it('upgrades v1 like the server', () => {
    const v1 = JSON.stringify({
      version: 1,
      generatedDayKeys: ['intro', DAY_A],
      pages: [
        { id: 'p0', elements: [noteEl()] },
        { id: 'p1', dayId: DAY_A, dayNumber: 1, elements: [] },
        { id: 'p2', elements: [] },
      ],
    });

    const doc = parseChapterDocument(v1);

    expect(doc.version).toBe(2);
    expect(doc.fillMode).toBe('autopilot');
    expect(doc.removedDayKeys).toEqual([]);
    expect(doc.generatedDayKeys).toEqual(['intro', DAY_A]);
    expect(doc.pages.map((p) => p.kind)).toEqual(['opener', 'day', 'custom']);
    expect(doc.pages.every((p) => p.arrangedBy === 'user')).toBe(true);
    expect(doc.pages[0].elements).toHaveLength(1);
    expect(doc.pages[1].dayNumber).toBe(1);
  });

  it('keeps v2 fields untouched', () => {
    const doc = parseChapterDocument(
      JSON.stringify({
        version: 2,
        fillMode: 'manual',
        generatedDayKeys: [DAY_A],
        removedDayKeys: [DAY_B],
        pages: [
          {
            id: 'p1',
            kind: 'day',
            dayId: DAY_A,
            dayNumber: 2,
            layoutId: 'photo-note.v1',
            arrangedBy: 'auto',
            manuallyPositioned: true,
            elements: [noteEl({ slotId: 'n1' })],
          },
        ],
      })
    );

    expect(doc.fillMode).toBe('manual');
    expect(doc.removedDayKeys).toEqual([DAY_B]);
    expect(doc.pages[0]).toMatchObject({
      kind: 'day',
      layoutId: 'photo-note.v1',
      arrangedBy: 'auto',
      manuallyPositioned: true,
    });
    expect(doc.pages[0].elements[0]).toMatchObject({ slotId: 'n1' });
  });

  it('falls back to an empty autopilot document for unusable input', () => {
    for (const bad of ['', 'not json', '[]', 'null']) {
      const doc = parseChapterDocument(bad);
      expect(doc).toMatchObject({ version: 2, fillMode: 'autopilot', pages: [] });
    }
  });

  it('keeps a legacy note and its text byte for byte through parse and serialize', () => {
    const text = '  a\r\nb\u00a0 ';
    const json = JSON.stringify({
      version: 2,
      fillMode: 'autopilot',
      generatedDayKeys: [],
      removedDayKeys: [],
      pages: [
        {
          id: 'p1',
          kind: 'opener',
          arrangedBy: 'auto',
          elements: [noteEl({ text, legacyNote: 'private' })],
        },
      ],
    });

    const doc = parseChapterDocument(json);
    const note = doc.pages[0].elements[0];
    expect(note).toMatchObject({ type: 'note', legacyNote: 'private' });
    expect(note.type === 'note' && note.text).toBe(text);

    const again = parseChapterDocument(serializeChapterDocument(doc)).pages[0].elements[0];
    expect(again.type === 'note' && again.text).toBe(text);
    expect(again.legacyNote).toBe('private');
  });

  it('keeps the mark of an edited old note, so sharing the chapter still asks', () => {
    const elements = parseChapterDocument(JSON.stringify({ version: 2, pages: [{ id: 'p', kind: 'custom', elements: [noteEl({ text: 'edited', legacyNote: 'edited' }), noteEl({ id: 'own', legacyNote: 'yes' })] }] })).pages[0].elements;
    expect(elements.map((element) => element.legacyNote)).toEqual(['edited', undefined]);
  });

  it('keeps the day a ticket belongs to, so a share link can hold it back until then', () => {
    const ticket = { id: 't', type: 'ticket', x: 0, y: 0, w: 50, h: 20, rotation: 0, zIndex: 1, mode: 'flight', dayId: 'return-day' };
    const elements = parseChapterDocument(JSON.stringify({ version: 2, pages: [{ id: 'p', kind: 'custom', elements: [ticket, { ...ticket, id: 'own', dayId: '  ' }] }] })).pages[0].elements;
    expect(elements.map((element) => ('dayId' in element ? element.dayId : 'none'))).toEqual(['return-day', 'none']);
  });

  it('never sets legacyNote on elements that did not carry it', () => {
    const doc = parseChapterDocument(
      JSON.stringify({ version: 2, pages: [{ id: 'p', kind: 'custom', elements: [noteEl()] }] })
    );
    expect('legacyNote' in doc.pages[0].elements[0]).toBe(false);
  });

  it('allows 4000 characters in a note and cuts the rest', () => {
    const make = (n: number) =>
      parseChapterDocument(
        JSON.stringify({
          version: 2,
          pages: [{ id: 'p', kind: 'custom', elements: [noteEl({ text: 'x'.repeat(n) })] }],
        })
      ).pages[0].elements[0];
    const at = make(4000);
    const over = make(4001);
    expect(at.type === 'note' && at.text.length).toBe(4000);
    expect(over.type === 'note' && over.text.length).toBe(4000);
  });

  it('keeps one map per day and renames duplicate element ids', () => {
    const map = (id: string, dayId?: string) => ({
      id,
      type: 'map',
      x: 5,
      y: 5,
      w: 50,
      h: 30,
      rotation: 0,
      zIndex: 1,
      ...(dayId ? { dayId } : {}),
    });
    const doc = parseChapterDocument(
      JSON.stringify({
        version: 2,
        pages: [
          {
            id: 'a',
            kind: 'day',
            elements: [map('m1', DAY_A), map('m1', DAY_B), map('m3', DAY_A)],
          },
        ],
      })
    );

    const elements = doc.pages[0].elements;
    expect(elements).toHaveLength(2);
    expect(elements.map((e) => e.type === 'map' && e.dayId)).toEqual([DAY_A, DAY_B]);
    expect(new Set(elements.map((e) => e.id)).size).toBe(2);
  });

  it('does not round weather temperatures the server stored', () => {
    const doc = parseChapterDocument(
      JSON.stringify({
        version: 2,
        pages: [
          {
            id: 'p',
            kind: 'day',
            elements: [
              { id: 'w', type: 'weather', x: 70, y: 3, w: 22, h: 10, rotation: 0, zIndex: 1, tempHighC: 21.6, tempLowC: -3.4 },
            ],
          },
        ],
      })
    );
    const weather = doc.pages[0].elements[0];
    expect(weather.type === 'weather' && [weather.tempHighC, weather.tempLowC]).toEqual([21.6, -3.4]);
  });
});

describe('server parity', () => {
  const el = (extra: Record<string, unknown>) => ({
    id: 'e1',
    type: 'note',
    x: 10,
    y: 10,
    w: 40,
    h: 20,
    rotation: 0,
    zIndex: 1,
    fontScale: 1,
    text: 't',
    ...extra,
  });
  const parseEl = (extra: Record<string, unknown>) =>
    parseChapterDocument(
      JSON.stringify({ version: 2, pages: [{ id: 'p', kind: 'custom', elements: [el(extra)] }] })
    ).pages[0].elements[0];

  it('keeps the highlight label of a stats element', () => {
    const stats = parseEl({ type: 'stats', highlightLabel: 'Longest hike', text: undefined, fontScale: undefined });
    expect(stats.type === 'stats' && stats.highlightLabel).toBe('Longest hike');
    const again = parseChapterDocument(
      serializeChapterDocument({
        version: 2,
        fillMode: 'autopilot',
        generatedDayKeys: [],
        removedDayKeys: [],
        pages: [{ id: 'p', kind: 'custom', arrangedBy: 'user', elements: [stats] }],
      })
    ).pages[0].elements[0];
    expect(again.type === 'stats' && again.highlightLabel).toBe('Longest hike');
  });

  it('cuts a stats highlight label at 80 characters like the server limit', () => {
    const stats = parseEl({ type: 'stats', highlightLabel: 'h'.repeat(120) });
    expect(stats.type === 'stats' && stats.highlightLabel).toHaveLength(80);
  });

  it('treats a missing version as v2, like the C# default', () => {
    const doc = parseChapterDocument(
      JSON.stringify({
        fillMode: 'manual',
        removedDayKeys: [DAY_B],
        pages: [{ id: 'p', kind: 'opener', arrangedBy: 'auto', elements: [] }],
      })
    );
    expect(doc.fillMode).toBe('manual');
    expect(doc.removedDayKeys).toEqual([DAY_B]);
    expect(doc.pages[0]).toMatchObject({ kind: 'opener', arrangedBy: 'auto' });
  });

  it('still upgrades an explicit v1 and rejects a non-numeric version', () => {
    const v1 = parseChapterDocument(JSON.stringify({ version: 1, pages: [{ id: 'p', elements: [] }] }));
    expect(v1.pages[0]).toMatchObject({ kind: 'custom', arrangedBy: 'user' });
    expect(parseChapterDocument(JSON.stringify({ version: 'two', pages: [{ id: 'p', elements: [] }] })).pages).toEqual([]);
  });

  it('keeps an element that hangs far off the page while 12% stays visible', () => {
    const wide = parseEl({ x: -50, w: 100, y: 10, h: 20 });
    expect([wide.x, wide.w]).toEqual([-50, 100]);
    const tall = parseEl({ y: -80, h: 100, x: 5, w: 30 });
    expect([tall.y, tall.h]).toEqual([-80, 100]);
    const edge = parseEl({ x: 90, w: 30 });
    expect(edge.x).toBe(90);
  });

  it('moves an element the server would reject back to the least visible position it accepts', () => {
    const left = parseEl({ x: -95, w: 100 });
    expect(left.x).toBeCloseTo(-88, 6);
    const right = parseEl({ x: 99, w: 30 });
    expect(right.x).toBeCloseTo(100 - 30 * 0.12, 6);
    const top = parseEl({ y: -500, h: 20 });
    expect(top.y).toBeCloseTo(20 * 0.12 - 20, 6);
    const below = parseEl({ y: 1000, h: 20 });
    expect(below.y).toBeCloseTo(100 - 20 * 0.12, 6);
  });
});

describe('isUpcoming', () => {
  afterEach(() => vi.useRealTimers());

  it('uses the given server today, not the clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-16T00:30:00'));

    expect(isUpcoming('2026-06-16', '2026-06-15')).toBe(true);
    expect(isUpcoming('2026-06-15', '2026-06-15')).toBe(false);
    expect(isUpcoming('2026-06-14', '2026-06-15')).toBe(false);

    vi.setSystemTime(new Date('2026-06-16T12:00:00Z'));
    expect(isUpcoming('2026-06-16', '2026-06-15')).toBe(true);
  });

  it('treats a day without a date as upcoming', () => {
    expect(isUpcoming(null, '2026-06-15')).toBe(true);
  });
});

describe('markUserArranged', () => {
  const page: JournalPageDocV2 = { id: 'p', kind: 'day', arrangedBy: 'auto', elements: [] };

  it('flips an auto page to user without mutating it', () => {
    const marked = markUserArranged(page);
    expect(marked.arrangedBy).toBe('user');
    expect(page.arrangedBy).toBe('auto');
  });

  it('returns a user page as is', () => {
    const user = { ...page, arrangedBy: 'user' as const };
    expect(markUserArranged(user)).toBe(user);
  });
});
