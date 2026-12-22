import { describe, expect, it } from 'vitest';
import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { anchorLeafKey, markerSlots, markersOnLeaves } from './markerPlacement';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const leaf = (key: string, kind: BookLeaf['kind'], extra: Partial<BookLeaf> = {}): BookLeaf => ({ key, kind, number: null, upcoming: false, ...extra });
const sequence: BookLeaf[] = [
  leaf('cover', 'cover'),
  leaf('inside-cover', 'inside-cover'),
  leaf('contents-0', 'contents', { pageIndex: 0 }),
  leaf('contents-1', 'contents', { pageIndex: 1 }),
  leaf(`${A}:p0`, 'opener', { tripId: A, pageIndex: 0 }),
  leaf(`${A}:p1`, 'day', { tripId: A, pageIndex: 1 }),
  leaf(`${A}:p2`, 'custom', { tripId: A, pageIndex: 2 }),
  leaf(`padding-${B}`, 'padding'),
  leaf(`${B}:opener`, 'opener', { tripId: B }),
];
const pageIds: Record<string, string> = { [`${A}:p0`]: 'p0', [`${A}:p1`]: 'p1', [`${A}:p2`]: 'p2' };
const pageIdOf = (l: BookLeaf) => pageIds[l.key];

const sticky = (id: string, anchor: JournalMarker['anchor']): JournalMarker =>
  ({ id, kind: 'sticky', anchor, x: 10, y: 10, w: 20, rotation: 0, text: 'n', tint: 'butter' }) as JournalMarker;
const tab = (id: string, anchor: JournalMarker['anchor']): JournalMarker => ({ id, kind: 'tab', anchor, edge: 'right', offset: 10, colour: 'navy' }) as JournalMarker;

describe('anchorLeafKey', () => {
  it('finds the leaf of a page anchor by trip and page id', () => {
    expect(anchorLeafKey(sticky('s', { chapterTripId: A, pageId: 'p2' }), sequence, pageIdOf)).toBe(`${A}:p2`);
  });

  it('drops a marker whose page no longer exists, without touching the marker', () => {
    const marker = sticky('s', { chapterTripId: A, pageId: 'gone' });
    expect(anchorLeafKey(marker, sequence, pageIdOf)).toBeUndefined();
    expect(marker.anchor.pageId).toBe('gone');
  });

  it('does not mistake another chapter for the page', () => {
    expect(anchorLeafKey(sticky('s', { chapterTripId: B, pageId: 'p1' }), sequence, pageIdOf)).toBeUndefined();
  });

  it('puts a chapter-only tab on the opener leaf of that chapter', () => {
    expect(anchorLeafKey(tab('t', { chapterTripId: A }), sequence, pageIdOf)).toBe(`${A}:p0`);
    expect(anchorLeafKey(tab('t', { chapterTripId: B }), sequence, pageIdOf)).toBe(`${B}:opener`);
  });

  it('puts a tab of an unknown chapter nowhere', () => {
    expect(anchorLeafKey(tab('t', { chapterTripId: '33333333-3333-4333-8333-333333333333' }), sequence, pageIdOf)).toBeUndefined();
  });

  it('maps each front-matter anchor to its leaf; contents means the first contents page', () => {
    expect(anchorLeafKey(tab('a', { frontMatter: 'cover' }), sequence, pageIdOf)).toBe('cover');
    expect(anchorLeafKey(tab('b', { frontMatter: 'bookplate' }), sequence, pageIdOf)).toBe('inside-cover');
    expect(anchorLeafKey(tab('c', { frontMatter: 'contents' }), sequence, pageIdOf)).toBe('contents-0');
  });
});

describe('markersOnLeaves', () => {
  const left = sticky('left', { chapterTripId: A, pageId: 'p1' });
  const right = sticky('right', { chapterTripId: A, pageId: 'p2' });
  const away = sticky('away', { chapterTripId: B, pageId: 'x' });
  const all = [left, right, away, tab('opener', { chapterTripId: A }), tab('cover', { frontMatter: 'cover' })];
  const ids = (list: JournalMarker[] | undefined) => (list ?? []).map((m) => m.id);

  it('shows a marker on its own leaf of a spread, whichever side it is on', () => {
    const shown = markersOnLeaves(all, sequence, [`${A}:p1`, `${A}:p2`], pageIdOf);
    expect(ids(shown.get(`${A}:p1`))).toEqual(['left']);
    expect(ids(shown.get(`${A}:p2`))).toEqual(['right']);
  });

  it('shows nothing for a marker whose leaf is not part of the visible spread', () => {
    const shown = markersOnLeaves(all, sequence, ['cover'], pageIdOf);
    expect(ids(shown.get('cover'))).toEqual(['cover']);
    expect([...shown.keys()]).toEqual(['cover']);
  });

  it('a spread turned away from its page no longer carries the marker', () => {
    const turned = markersOnLeaves(all, sequence, [`${A}:p0`, `${A}:p1`], pageIdOf);
    expect(ids(turned.get(`${A}:p1`))).toEqual(['left']);
    expect(turned.has(`${A}:p2`)).toBe(false);
    expect(ids(turned.get(`${A}:p0`))).toEqual(['opener']);
  });

  it('keeps the marker order within a leaf', () => {
    const two = [sticky('first', { chapterTripId: A, pageId: 'p1' }), sticky('second', { chapterTripId: A, pageId: 'p1' })];
    expect(ids(markersOnLeaves(two, sequence, [`${A}:p1`], pageIdOf).get(`${A}:p1`))).toEqual(['first', 'second']);
  });
});

describe('markerSlots', () => {
  const p1 = sequence[5];
  const p2 = sequence[6];

  it('puts each visible leaf in its own frame slot', () => {
    const markers = [sticky('a', { chapterTripId: A, pageId: 'p1' }), sticky('b', { chapterTripId: A, pageId: 'p2' })];
    expect(markerSlots(markers, sequence, { left: p1, right: p2, leftVoid: false }, pageIdOf)).toMatchObject([
      { index: 0, leafKey: p1.key, markers: [markers[0]] },
      { index: 1, leafKey: p2.key, markers: [markers[1]] },
    ]);
  });

  it('a single right leaf is slot 0, unless an empty left half precedes it', () => {
    const markers = [sticky('b', { chapterTripId: A, pageId: 'p2' })];
    expect(markerSlots(markers, sequence, { right: p2, leftVoid: false }, pageIdOf)).toMatchObject([{ index: 0, leafKey: p2.key, markers }]);
    expect(markerSlots(markers, sequence, { right: p2, leftVoid: true }, pageIdOf)).toMatchObject([{ index: 1, leafKey: p2.key, markers }]);
  });

  it('a visible leaf without markers still gets an empty slot', () => {
    expect(markerSlots([], sequence, { left: p1, right: p2, leftVoid: false }, pageIdOf)).toMatchObject([
      { index: 0, leafKey: p1.key, markers: [] },
      { index: 1, leafKey: p2.key, markers: [] },
    ]);
  });
});
