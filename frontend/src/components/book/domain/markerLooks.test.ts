import { describe, expect, it } from 'vitest';
import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { TODAY_RIBBON_ID, lookAt, movingBetween, placeMarkers, settledOffset, sheetsRead, roomBesideRibbon } from './markerLooks';
import { ribbonLanes } from './ribbonPlacement';

const TRIP = '00000000-0000-4000-8000-0000000000a1';
const sequence = [
  { key: 'cover', kind: 'cover' },
  { key: 'bookplate', kind: 'inside-cover' },
  { key: 'contents', kind: 'contents', pageIndex: 0 },
  ...['p3', 'p4', 'p5', 'p6'].map((key, pageIndex) => ({ key, kind: 'day', tripId: TRIP, pageIndex })),
] as unknown as BookLeaf[];
const pageIdOf = (leaf: BookLeaf) => (leaf.tripId ? leaf.key : undefined);
const on = (pageId: string) => ({ chapterTripId: TRIP, pageId });
const sticky = (pageId: string, patch: Partial<JournalMarker> = {}): JournalMarker => ({ id: `s-${pageId}`, kind: 'sticky', anchor: on(pageId), text: 'hi', x: 88, y: 20, w: 20, rotation: 4, ...patch });
const ribbon = (id: string, pageId: string, offset: number): JournalMarker => ({ id, kind: 'ribbon', anchor: on(pageId), edge: 'top', offset, colour: 'navy' });
const place = (markers: JournalMarker[], today?: Parameters<typeof placeMarkers>[3]) => placeMarkers(markers, sequence, pageIdOf, today);

describe('sheetsRead', () => {
  it('counts the sheets lying on the left for every visible leaf', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(sheetsRead)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
});

describe('lookAt', () => {
  it('shows a marker in full on its own page and only its overhang elsewhere', () => {
    const [marker] = place([sticky('p4')]);
    expect(lookAt(marker, 3, 'spread')).toMatchObject({ open: true, side: 'right', mirrored: false });
    expect(lookAt(marker, 1, 'spread')).toMatchObject({ open: false, side: 'right', mirrored: false, sides: ['right'] });
  });

  it('puts it on the other side, mirrored and blank, once its sheet is turned', () => {
    const [marker] = place([sticky('p4')]);
    const look = lookAt(marker, 5, 'spread');
    expect(look).toMatchObject({ open: false, side: 'left', mirrored: true, sides: ['left'] });
    expect(look.marker).toMatchObject({ x: -8, rotation: -4, text: '', title: '' });
  });

  it('a left page keeps its face once read and shows its back while unread', () => {
    const [marker] = place([sticky('p3', { x: -8 })]);
    expect(lookAt(marker, 5, 'spread')).toMatchObject({ side: 'left', mirrored: false, sides: ['left'] });
    expect(lookAt(marker, 0, 'spread')).toMatchObject({ side: 'right', mirrored: true, sides: ['right'] });
  });

  it('never peeks past the spine', () => {
    const [marker] = place([sticky('p4', { x: -8 })]);
    expect(lookAt(marker, 1, 'spread').sides).toEqual([]);
    expect(lookAt(marker, 5, 'spread').sides).toEqual([]);
  });

  it('a single page has only the leaf on screen open, its facing page is hidden', () => {
    const [marker] = place([sticky('p4')]);
    expect(lookAt(marker, 3, 'single')).toMatchObject({ open: false, side: 'right' });
    expect(lookAt(marker, 4, 'single').open).toBe(true);
  });

  it('on a single page every marker keeps its own place and face, never mirrored', () => {
    const placed = placeMarkers([sticky('p4'), sticky('p3', { x: -8 }), ribbon('r', 'p5', 70)], sequence, pageIdOf, undefined, 'single');
    for (const entry of placed)
      for (const open of [1, 2, 3, 4, 5, 6]) expect(lookAt(entry, open, 'single')).toMatchObject({ marker: entry.marker, mirrored: false, side: entry.leafIndex % 2 === 1 ? 'left' : 'right' });
    expect(lookAt(placed[1], 1, 'single').sides).toEqual(['left']);
    expect(lookAt(placed[2], 1, 'single').sides).toEqual(['top', 'bottom']);
  });

  it('on a single page a marker is gone once its page is turned, the today ribbon too, and back when you turn back', () => {
    const placed = placeMarkers([sticky('p4'), ribbon('r', 'p4', 70)], sequence, pageIdOf, { leafKey: 'p4', x: 20 }, 'single');
    expect(placed).toHaveLength(3);
    for (const entry of placed) {
      for (const open of [0, 1, 3]) expect(lookAt(entry, open, 'single')).toMatchObject({ gone: false, open: false });
      expect(lookAt(entry, 4, 'single')).toMatchObject({ gone: false, open: true });
      for (const open of [5, 6]) expect(lookAt(entry, open, 'single')).toMatchObject({ gone: true, open: false, sides: [] });
      expect(lookAt(entry, 6, 'spread').gone).toBe(false);
    }
  });

  it('on the closed cover of a single page nothing sticks out at the spine', () => {
    const [left, right] = placeMarkers([sticky('p3', { x: -8 }), sticky('p4')], sequence, pageIdOf, undefined, 'single');
    expect(lookAt(left, 0, 'single').sides).toEqual([]);
    expect(lookAt(right, 0, 'single').sides).toEqual(['right']);
  });

  it('a ribbon sticks out at the top and the bottom wherever the book is open', () => {
    const [marker] = place([ribbon('r', 'p4', 30)]);
    for (const at of [0, 1, 5]) expect(lookAt(marker, at, 'spread').sides).toEqual(['top', 'bottom']);
  });
});

describe('placeMarkers', () => {
  it('drops a marker whose page is gone', () => {
    expect(place([sticky('deleted')])).toEqual([]);
  });

  it('adds the today ribbon to its page with its colour, none while nobody picked one', () => {
    const [plain] = place([], { leafKey: 'p5' });
    expect(plain).toMatchObject({ leafKey: 'p5', marker: { id: TODAY_RIBBON_ID, colour: undefined, today: true, tail: RIBBON.drop } });
    expect(place([], { leafKey: 'p5', colour: 'navy' })[0].marker.colour).toBe('navy');
    expect(place([], { leafKey: 'gone' })).toEqual([]);
  });

  it('keeps ribbons apart on both sides of the spine, whichever page they were placed on', () => {
    const placed = place([ribbon('a', 'p4', 30), ribbon('b', 'p3', 70), ribbon('c', 'p6', 31)], { leafKey: 'p5', x: 29 });
    for (const at of [0, 1, 5]) {
      const xs = placed.map((entry) => lookAt(entry, at, 'spread')).map(({ marker, side }) => (side === 'right' ? 1 : -1) * (side === 'right' ? marker.offset! : 100 - marker.offset!));
      const sorted = [...xs].map((x) => (Math.abs(x) / 100) * PAGE_W).sort((p, q) => p - q);
      sorted.slice(1).forEach((x, i) => expect(x - sorted[i]).toBeGreaterThanOrEqual(RIBBON.gap - 0.01));
    }
  });
});

describe('ribbonLanes', () => {
  it('leaves ribbons that have room where they were put', () => {
    expect(ribbonLanes([100, 300])).toEqual([100, 300]);
  });
  it('the later ribbon gives way, never one already in the book', () => {
    expect(ribbonLanes([190, 180])).toEqual([190, 190 - RIBBON.gap]);
    expect(ribbonLanes([190, 195])).toEqual([190, 190 + RIBBON.gap]);
  });
  it('on a single page also keeps a ribbon off the mirror image of another', () => {
    const [a, b] = ribbonLanes([0.3 * PAGE_W, 0.72 * PAGE_W], true);
    expect(Math.abs(a - (PAGE_W - b))).toBeGreaterThanOrEqual(RIBBON.gap - 0.01);
    expect(Math.abs(a - b)).toBeGreaterThanOrEqual(RIBBON.gap - 0.01);
  });
  it('stays on the page and never stacks two when there are more than fit', () => {
    const lanes = ribbonLanes(Array.from({ length: 60 }, () => 480));
    expect(Math.min(...lanes)).toBeGreaterThan(0);
    expect(Math.max(...lanes)).toBeLessThan(PAGE_W);
    expect(new Set(lanes).size).toBe(60);
  });
});

describe('settledOffset', () => {
  const pct = (px: number) => (px / PAGE_W) * 100;
  const placed = place([ribbon('a', 'p4', 40), ribbon('b', 'p6', 70)]);
  const at = (offset: number, heading?: { from: number; dir: 1 | -1 }) => settledOffset({ id: 'new', offset, leafIndex: 4 }, placed, 'spread', heading);
  it('keeps a free place and snaps off a taken one to the nearer side', () => {
    expect(at(55)).toBeCloseTo(55, 1);
    expect(at(41)).toBeCloseTo(40 + pct(RIBBON.gap), 1);
    expect(at(39)).toBeCloseTo(40 - pct(RIBBON.gap), 1);
  });
  it('a key step goes on past a neighbour, on a left page too', () => {
    const from = 40 - pct(RIBBON.gap);
    expect(at(from + 1, { from, dir: 1 })).toBeCloseTo(40 + pct(RIBBON.gap), 1);
    const left = 60 - pct(RIBBON.gap);
    expect(settledOffset({ id: 'new', offset: left + 1, leafIndex: 3 }, placed, 'spread', { from: left, dir: 1 })).toBeCloseTo(60 + pct(RIBBON.gap), 1);
  });
  it('a key step stays where it is when there is no room that way', () => {
    const edge = place([ribbon('a', 'p4', 95)]);
    const from = 95 - pct(RIBBON.gap);
    expect(settledOffset({ id: 'new', offset: from + 1, leafIndex: 4 }, edge, 'spread', { from, dir: 1 })).toBeCloseTo(from, 1);
  });
});

describe('movingBetween', () => {
  it('moves only the markers of the turned sheets', () => {
    const placed = place([sticky('p3', { x: -8 }), sticky('p4'), sticky('p5', { x: -8 }), sticky('p6')]);
    const moving = (from: number, to: number) => placed.filter(movingBetween(from, to, 'spread')).map((entry) => entry.leafKey);
    expect(moving(3, 5)).toEqual(['p4', 'p5']);
    expect(moving(5, 3)).toEqual(['p4', 'p5']);
    expect(moving(1, 5)).toEqual(['p3', 'p4', 'p5']);
    expect(moving(3, 4)).toEqual([]);
  });
});

describe('roomBesideRibbon', () => {
  const today = (x: number) => lookAt(place([], { leafKey: 'p5', x })[0], 5, 'single');
  it('ends press areas where the one of the today ribbon starts, on the side it is near', () => {
    const near = roomBesideRibbon(today(95), 'right');
    expect(near).toBeGreaterThanOrEqual(0);
    expect(near).toBeLessThan(24);
    expect(roomBesideRibbon(today(95), 'left')).toBeGreaterThan(300);
    expect(roomBesideRibbon(today(3), 'left')).toBeLessThan(24);
  });
  it('sets no limit on a page without the ribbon', () => {
    expect(roomBesideRibbon(undefined, 'right')).toBe(Infinity);
  });
});
