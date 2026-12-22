import { describe, expect, it } from 'vitest';
import { MARKER_CATALOG, TAB_COLOURS } from './catalog';
import { sanitizeMarkers, sharedMarkers } from './bookMarkers';
import type { SharedJournalMarkerDto } from '@/lib/types';

const TRIP = '33333333-3333-4333-8333-333333333333';
const { sticky, stage, maxOverhangFraction: overhang, spineOverhangFraction: sideways } = MARKER_CATALOG;

const tab = (extra: Record<string, unknown> = {}) => ({
  id: 't1',
  kind: 'tab',
  anchor: { chapterTripId: TRIP },
  edge: 'right',
  offset: 20,
  colour: 'navy',
  ...extra,
});
const note = (extra: Record<string, unknown> = {}) => ({
  id: 's1',
  kind: 'sticky',
  anchor: { chapterTripId: TRIP, pageId: 'p1' },
  text: 'hello',
  tint: 'rose',
  x: 10,
  y: 10,
  w: 20,
  rotation: 3,
  ...extra,
});

describe('sanitizeMarkers', () => {
  it('keeps valid ribbons, tabs and stickies unchanged', () => {
    const ribbon = { id: 'r1', kind: 'ribbon', anchor: { frontMatter: 'contents' }, edge: 'top', offset: 50, colour: 'brass' };
    const list = [ribbon, tab({ text: 'Day 1' }), note()];
    expect(sanitizeMarkers(list)).toEqual(list);
  });

  it('ignores anything that is not a list and drops non-objects', () => {
    expect(sanitizeMarkers(undefined)).toEqual([]);
    expect(sanitizeMarkers({})).toEqual([]);
    expect(sanitizeMarkers([null, 3, 'x', note()])).toEqual([note()]);
  });

  it('keeps at most the catalog maximum', () => {
    const many = Array.from({ length: MARKER_CATALOG.max + 1 }, (_, i) => tab({ id: `t${i}` }));
    expect(sanitizeMarkers(many)).toHaveLength(MARKER_CATALOG.max);
  });

  it('cuts sticky text to the maximum and tab text to 80', () => {
    const [s] = sanitizeMarkers([note({ text: 'x'.repeat(MARKER_CATALOG.stickyTextMax + 1) })]);
    expect(s.text).toHaveLength(MARKER_CATALOG.stickyTextMax);
    const [t] = sanitizeMarkers([tab({ text: 'y'.repeat(200) })]);
    expect(t.text).toHaveLength(80);
  });

  it('drops a marker with a bad kind, edge, offset, id or duplicate id', () => {
    expect(sanitizeMarkers([tab({ kind: 'flag' })])).toEqual([]);
    expect(sanitizeMarkers([tab({ edge: 'middle' })])).toEqual([]);
    expect(sanitizeMarkers([tab({ edge: undefined })])).toEqual([]);
    expect(sanitizeMarkers([tab({ offset: undefined })])).toEqual([]);
    expect(sanitizeMarkers([tab({ id: '' })])).toEqual([]);
    expect(sanitizeMarkers([tab({ id: ' ' })])).toEqual([]);
    expect(sanitizeMarkers([tab({ id: 'i'.repeat(65) })])).toEqual([]);
    expect(sanitizeMarkers([tab(), tab({ offset: 30 })])).toHaveLength(1);
  });

  it('requires exactly one of chapter or front matter in the anchor', () => {
    expect(sanitizeMarkers([tab({ anchor: undefined })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: {} })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { chapterTripId: TRIP, frontMatter: 'cover' } })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { chapterTripId: 'nope' } })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { frontMatter: 'index' } })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { frontMatter: 'cover', pageId: 'p1' } })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { chapterTripId: TRIP, pageId: 'p'.repeat(65) } })])).toEqual([]);
    expect(sanitizeMarkers([tab({ anchor: { chapterTripId: TRIP, pageId: null } })])).toHaveLength(1);
  });

  it('needs a page for every kind but a tab', () => {
    expect(sanitizeMarkers([note({ anchor: { chapterTripId: TRIP } })])).toEqual([]);
    expect(
      sanitizeMarkers([{ id: 'r', kind: 'ribbon', anchor: { chapterTripId: TRIP }, edge: 'top', offset: 1, colour: 'navy' }])
    ).toEqual([]);
  });

  it('clamps offset to 0 to 100 and falls back to the first colour or tint', () => {
    expect(sanitizeMarkers([tab({ offset: 150 })])[0].offset).toBe(100);
    expect(sanitizeMarkers([tab({ offset: -4 })])[0].offset).toBe(0);
    expect(sanitizeMarkers([tab({ colour: 'neon' })])[0].colour).toBe(TAB_COLOURS[0]);
    expect(sanitizeMarkers([note({ tint: 'neon' })])[0].tint).toBe(MARKER_CATALOG.stickyTints[0]);
  });

  it('strips fields that do not belong to the kind, and a ribbon text', () => {
    const [t] = sanitizeMarkers([tab({ x: 1, y: 2, w: 20, rotation: 1, tint: 'rose' })]);
    expect(t).not.toHaveProperty('x');
    expect(t).not.toHaveProperty('tint');
    const [s] = sanitizeMarkers([note({ edge: 'top', offset: 5, colour: 'navy' })]);
    expect(s).not.toHaveProperty('edge');
    expect(s).not.toHaveProperty('colour');
    const [r] = sanitizeMarkers([{ id: 'r', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 1, colour: 'navy', text: 'no' }]);
    expect(r).not.toHaveProperty('text');
  });

  it('clamps sticky width and rotation and drops a sticky without text or position', () => {
    const [s] = sanitizeMarkers([note({ w: 90, rotation: 40 })]);
    expect(s.w).toBe(sticky.maxW);
    expect(s.rotation).toBe(sticky.maxRotation);
    expect(sanitizeMarkers([note({ w: 1, rotation: -90 })]).map((m) => [m.w, m.rotation])).toEqual([
      [sticky.minW, sticky.minRotation],
    ]);
    expect(sanitizeMarkers([note({ text: undefined })])).toEqual([]);
    expect(sanitizeMarkers([note({ x: undefined })])).toEqual([]);
    expect(sanitizeMarkers([note({ rotation: 'a' })])).toEqual([]);
  });

  it('clamps a sticky so it overhangs a page edge by at most the allowed fraction of its width', () => {
    const w = 20;
    const h = (w * stage.w) / stage.h;
    const [far] = sanitizeMarkers([note({ w, x: -50, y: -50 })]);
    expect(far.x).toBeCloseTo(-sideways * w);
    expect(far.y).toBeCloseTo(-overhang * h);
    const [past] = sanitizeMarkers([note({ w, x: 500, y: 500 })]);
    expect(past.x! + w).toBeCloseTo(100 + sideways * w);
    expect(past.y! + h).toBeCloseTo(100 + overhang * h);
    const inside = sanitizeMarkers([note({ w, x: -sideways * w, y: 0 })])[0];
    expect(inside.x).toBeCloseTo(-sideways * w);
  });

  it('drops a NUL from text', () => {
    expect(sanitizeMarkers([note({ text: 'a\0b' })])[0].text).toBe('ab');
  });
});

describe('sticky design, header and title', () => {
  it.each(MARKER_CATALOG.stickyDesigns)('keeps the %s design with its header and title', (design) => {
    const list = [note({ design, header: true, title: 'Packing' })];
    expect(sanitizeMarkers(list)).toEqual(list);
  });

  it('keeps a header that is off and a note without the new fields as they are', () => {
    const list = [note({ header: false }), note({ id: 's2' })];
    expect(sanitizeMarkers(list)).toStrictEqual(list);
  });

  it('drops invalid values but keeps the note', () => {
    expect(sanitizeMarkers([note({ design: 'glitter', header: 'yes', title: 7 })])).toStrictEqual([note()]);
  });

  it('cuts a long title and strips NUL from it', () => {
    const [marker] = sanitizeMarkers([note({ title: `a\0${'t'.repeat(100)}` })]);
    expect(marker.title).toBe(`a${'t'.repeat(MARKER_CATALOG.stickyTitleMax - 1)}`);
  });

  it('never gives them to a ribbon or a tab', () => {
    expect(sanitizeMarkers([tab({ design: 'torn', header: true, title: 'x' })])).toStrictEqual([tab()]);
  });

  it('keeps a stored note that hangs half over a side edge', () => {
    const [marker] = sanitizeMarkers([note({ x: -MARKER_CATALOG.spineOverhangFraction * 20 })]);
    expect(marker.x).toBeCloseTo(-10);
  });

  it('reads them from a share link, where unset fields are null', () => {
    const dto: SharedJournalMarkerDto = {
      id: 's1', kind: 'sticky', pageId: 'p1', edge: null, offset: null, colour: null, text: 'hi',
      x: 10, y: 10, w: 20, rotation: 0, tint: 'rose', design: 'pinned', header: true, title: 'Packing',
    };
    expect(sharedMarkers([dto], TRIP)[0]).toMatchObject({ design: 'pinned', header: true, title: 'Packing' });
    expect(sharedMarkers([{ ...dto, design: null, header: null, title: null }], TRIP)[0]).not.toHaveProperty('design');
  });
});

describe('sharedMarkers', () => {
  const dto = (extra: Partial<SharedJournalMarkerDto>): SharedJournalMarkerDto => ({
    id: 'm',
    kind: 'sticky',
    pageId: null,
    edge: null,
    offset: null,
    colour: null,
    text: null,
    x: null,
    y: null,
    w: null,
    rotation: null,
    tint: null,
    design: null,
    header: null,
    title: null,
    ...extra,
  });

  it('anchors a page marker to the shared trip and its page', () => {
    const [marker] = sharedMarkers([dto({ kind: 'sticky', pageId: 'p1', text: 'hi', x: 5, y: 6, w: 20, rotation: 2, tint: 'sage' })], TRIP);
    expect(marker).toMatchObject({ kind: 'sticky', anchor: { chapterTripId: TRIP, pageId: 'p1' }, text: 'hi', x: 5, y: 6, w: 20, rotation: 2, tint: 'sage' });
  });

  it('anchors a page-less tab to the chapter', () => {
    const [marker] = sharedMarkers([dto({ kind: 'tab', edge: 'right', offset: 20, colour: 'navy', text: 'Day 1' })], TRIP);
    expect(marker.anchor).toEqual({ chapterTripId: TRIP });
    expect(marker.text).toBe('Day 1');
  });

  it('applies the same rules as the book: a page-less sticky and a bad edge are dropped', () => {
    expect(sharedMarkers([dto({ kind: 'sticky', text: 'x', x: 1, y: 1, w: 20, rotation: 0 }), dto({ id: 'r', kind: 'ribbon', pageId: 'p1', edge: 'diagonal', offset: 5 })], TRIP)).toEqual([]);
  });
});
