import { describe, expect, it } from 'vitest';
import { NEW_MARKER } from '../config/markerKinds';
import { STICKY_DEFAULT_W_PCT } from '../config/markers';
import { sanitizeMarkers, type JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { MARKER_CATALOG } from './catalog';
import { addTargetFor, markersFull, newMarker, newMarkerAt } from './markerAdd';
import { stickyHeightPct } from './markerGeometry';
import { anchorLeafKey } from './markerPlacement';

const A = '11111111-1111-4111-8111-111111111111';
const leaf = (key: string, kind: BookLeaf['kind'], extra: Partial<BookLeaf> = {}): BookLeaf => ({ key, kind, number: null, upcoming: false, ...extra });
const cover = leaf('cover', 'cover');
const inside = leaf('inside-cover', 'inside-cover');
const contents0 = leaf('contents-0', 'contents', { pageIndex: 0 });
const contents1 = leaf('contents-1', 'contents', { pageIndex: 1 });
const opener = leaf(`${A}:p0`, 'opener', { tripId: A, pageIndex: 0 });
const day1 = leaf(`${A}:p1`, 'day', { tripId: A, pageIndex: 1 });
const day2 = leaf(`${A}:p2`, 'day', { tripId: A, pageIndex: 2 });
const emptyOpener = leaf(`${A}:opener`, 'opener', { tripId: A });
const padding = leaf('padding-x', 'padding');
const ids: Record<string, string> = { [opener.key]: 'p0', [day1.key]: 'p1', [day2.key]: 'p2' };
const pageIdOf = (l: BookLeaf) => ids[l.key];
const sequence = [cover, inside, contents0, contents1, opener, day1, day2];
const leafOf = (m: JournalMarker) => anchorLeafKey(m, sequence, pageIdOf);

describe('where a tapped marker goes', () => {
  it('takes the right leaf of a spread, on its right (fore) edge', () => {
    const target = addTargetFor('ribbon', { left: day1, right: day2 }, pageIdOf)!;
    expect(target).toEqual({ anchor: { chapterTripId: A, pageId: 'p2' }, side: 'right', leafKey: day2.key });
    expect(addTargetFor('sticky', { left: day1, right: day2 }, pageIdOf)?.side).toBe('right');
  });

  it('puts a tab on the left leaf of a spread, because the chapter tabs fill the right fore edge', () => {
    const target = addTargetFor('tab', { left: day1, right: day2 }, pageIdOf)!;
    expect(target).toEqual({ anchor: { chapterTripId: A, pageId: 'p1' }, side: 'left', leafKey: day1.key });
    expect(newMarker('tab', target, [], 'id-1', leafOf)).toMatchObject({ edge: 'left', anchor: target.anchor });
    expect(addTargetFor('tab', { left: padding, right: day2 }, pageIdOf)?.side).toBe('right');
    expect(addTargetFor('tab', { right: day1 }, pageIdOf)?.side).toBe('right');
  });

  it('falls back to the left leaf, whose fore edge is the left one, when the right has no anchor', () => {
    const target = addTargetFor('sticky', { left: day2, right: padding }, pageIdOf)!;
    expect(target).toEqual({ anchor: { chapterTripId: A, pageId: 'p2' }, side: 'left', leafKey: day2.key });
    expect(newMarker('tab', addTargetFor('tab', { left: day2, right: padding }, pageIdOf)!, [], 'id-1', leafOf).edge).toBe('left');
  });

  it('uses the only leaf of a single-page view as a right leaf', () => {
    expect(addTargetFor('ribbon', { right: day1 }, pageIdOf)?.side).toBe('right');
  });

  it.each([
    ['cover', cover, 'cover'],
    ['inside cover', inside, 'bookplate'],
    ['first contents page', contents0, 'contents'],
  ])('anchors on the %s by its front-matter name', (_n, front, name) => {
    expect(addTargetFor('sticky', { right: front }, pageIdOf)?.anchor).toEqual({ frontMatter: name });
  });

  it('has no anchor on a later contents page, so the other leaf is used', () => {
    expect(addTargetFor('sticky', { right: contents1 }, pageIdOf)).toBeUndefined();
    expect(addTargetFor('sticky', { left: contents0, right: contents1 }, pageIdOf)).toMatchObject({ anchor: { frontMatter: 'contents' }, side: 'left' });
  });

  it('only a tab may hang on a chapter that has no page yet; a ribbon or sticky takes the other leaf', () => {
    expect(addTargetFor('tab', { right: emptyOpener }, pageIdOf)?.anchor).toEqual({ chapterTripId: A });
    expect(addTargetFor('ribbon', { right: emptyOpener }, pageIdOf)).toBeUndefined();
    expect(addTargetFor('sticky', { left: day1, right: emptyOpener }, pageIdOf)?.side).toBe('left');
  });

  it('finds nothing on a book with no leaf to pin to', () => {
    expect(addTargetFor('ribbon', {}, pageIdOf)).toBeUndefined();
    expect(addTargetFor('ribbon', { right: padding }, pageIdOf)).toBeUndefined();
  });
});

describe('a new marker', () => {
  const right = addTargetFor('ribbon', { right: day2 }, pageIdOf)!;
  const left = addTargetFor('ribbon', { left: day1 }, pageIdOf)!;

  it('hangs a ribbon from the top edge near the fore edge, whichever side', () => {
    expect(newMarker('ribbon', right, [], 'r', leafOf)).toMatchObject({ kind: 'ribbon', edge: 'top', colour: NEW_MARKER.ribbon.colour, offset: 100 - NEW_MARKER.ribbon.fromOuter });
    expect(newMarker('ribbon', left, [], 'r', leafOf)).toMatchObject({ edge: 'top', offset: NEW_MARKER.ribbon.fromOuter });
  });

  it('puts a tab on the fore edge with an empty label and its default colour', () => {
    expect(newMarker('tab', right, [], 't', leafOf)).toMatchObject({ kind: 'tab', edge: 'right', offset: NEW_MARKER.tab.along, colour: NEW_MARKER.tab.colour, text: '' });
    expect(newMarker('tab', left, [], 't', leafOf).edge).toBe('left');
  });

  it('puts a butter sticky at the default width inside the page, near the fore edge', () => {
    const onRight = newMarker('sticky', right, [], 's', leafOf);
    const onLeft = newMarker('sticky', left, [], 's', leafOf);
    expect(onRight).toMatchObject({ kind: 'sticky', tint: 'butter', w: STICKY_DEFAULT_W_PCT, text: '' });
    expect(onRight.x! + onRight.w!).toBeCloseTo(100 - NEW_MARKER.sticky.inset);
    expect(onLeft.x).toBeCloseTo(NEW_MARKER.sticky.inset);
    expect(onRight.y! + stickyHeightPct(onRight.w!)).toBeLessThan(100);
  });

  it.each(['ribbon', 'tab', 'sticky'] as const)('%s passes the document sanitizer unchanged', (kind) => {
    const marker = newMarker(kind, addTargetFor(kind, { right: day2 }, pageIdOf)!, [], crypto.randomUUID(), leafOf);
    expect(sanitizeMarkers([marker])).toEqual([marker]);
  });

  it.each(['ribbon', 'tab'] as const)('steps a second %s along the edge instead of stacking it on the first', (kind) => {
    const target = addTargetFor(kind, { right: day2 }, pageIdOf)!;
    const first = newMarker(kind, target, [], 'a', leafOf);
    const second = newMarker(kind, target, [first], 'b', leafOf);
    const third = newMarker(kind, target, [first, second], 'c', leafOf);
    const offsets = [first, second, third].map((m) => m.offset);
    expect(new Set(offsets).size).toBe(3);
    expect(Math.abs(second.offset! - first.offset!)).toBeGreaterThanOrEqual(NEW_MARKER[kind].step * 0.75);
  });

  it('does not step because of a marker on another page', () => {
    const target = addTargetFor('tab', { right: day2 }, pageIdOf)!;
    const elsewhere: JournalMarker = { ...newMarker('tab', addTargetFor('tab', { right: day1 }, pageIdOf)!, [], 'a', leafOf) };
    expect(newMarker('tab', target, [elsewhere], 'b', leafOf).offset).toBe(NEW_MARKER.tab.along);
  });

  it('steps off a tab drawn on the same leaf even when it hangs on the chapter, not the page', () => {
    const target = addTargetFor('tab', { right: opener }, pageIdOf)!;
    const onChapter: JournalMarker = { id: 'c', kind: 'tab', anchor: { chapterTripId: A }, edge: 'right', offset: NEW_MARKER.tab.along, colour: 'forest', text: '' };
    expect(newMarker('tab', target, [onChapter], 'b', leafOf).offset).not.toBe(NEW_MARKER.tab.along);
  });

  it('staggers a second sticky so its corner does not hide the first', () => {
    const target = addTargetFor('sticky', { right: day2 }, pageIdOf)!;
    const first = newMarker('sticky', target, [], 'a', leafOf);
    const second = newMarker('sticky', target, [first], 'b', leafOf);
    expect(second.y).toBeGreaterThan(first.y!);
    expect(second.y! + stickyHeightPct(second.w!)).toBeLessThanOrEqual(100 + MARKER_CATALOG.maxOverhangFraction * 100);
  });

  it('keeps stepping inside the page when the edge is full', () => {
    const target = addTargetFor('tab', { right: day2 }, pageIdOf)!;
    const list: JournalMarker[] = [];
    for (let i = 0; i < 12; i++) list.push(newMarker('tab', target, list, `t${i}`, leafOf));
    for (const m of list) expect(m.offset).toBeGreaterThan(0);
    for (const m of list) expect(m.offset).toBeLessThan(100);
  });
});

describe('a marker dropped from the tray', () => {
  const anchor = { chapterTripId: A, pageId: 'p2' };

  it('snaps a ribbon or tab to the nearest edge at the drop point', () => {
    expect(newMarkerAt('ribbon', anchor, { x: 40, y: 3 }, 'r')).toMatchObject({ edge: 'top', offset: 40 });
    expect(newMarkerAt('tab', anchor, { x: 99, y: 60 }, 't')).toMatchObject({ edge: 'right', offset: 60 });
    expect(newMarkerAt('tab', anchor, { x: 2, y: 20 }, 't')).toMatchObject({ edge: 'left', offset: 20 });
  });

  it('centres a sticky on the drop point, and edges may overhang by at most 45 % of its width', () => {
    const middle = newMarkerAt('sticky', anchor, { x: 50, y: 50 }, 's');
    expect(middle.x! + middle.w! / 2).toBeCloseTo(50);
    const edge = newMarkerAt('sticky', anchor, { x: 100, y: 50 }, 's', 'left');
    expect(edge.x! + edge.w! - 100).toBeLessThanOrEqual(MARKER_CATALOG.maxOverhangFraction * edge.w! + 1e-9);
    const spine = newMarkerAt('sticky', anchor, { x: 100, y: 50 }, 's', 'right');
    expect(spine.x! + spine.w! / 2).toBeCloseTo(100);
  });
});

describe('the marker cap', () => {
  it('is reached at the catalog maximum', () => {
    const many = Array.from({ length: MARKER_CATALOG.max }, (_, i) => newMarker('tab', addTargetFor('tab', { right: day2 }, pageIdOf)!, [], `m${i}`, leafOf));
    expect(markersFull(many)).toBe(true);
    expect(markersFull(many.slice(1))).toBe(false);
  });
});
