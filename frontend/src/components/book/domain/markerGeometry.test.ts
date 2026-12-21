import { describe, expect, it } from 'vitest';
import { MARKER_SIZES } from '../config/markers';
import { PAGE_H, PAGE_W } from '../config/stage';
import { MARKER_CATALOG } from './catalog';
import {
  clampOffset,
  clampSticky,
  edgeBox,
  nearestEdge,
  nudgeMarker,
  resizeSticky,
  slideEdgeMarker,
  stickyHeightPct,
} from './markerGeometry';
import type { JournalMarker } from './bookMarkers';

const { maxOverhangFraction: CAP, sticky } = MARKER_CATALOG;
const mid = (sticky.minW + sticky.maxW) / 2;

describe('clampSticky', () => {
  it('leaves a sticky that lies within the page alone', () => {
    expect(clampSticky({ x: 30, y: 40, w: mid })).toEqual({ x: 30, y: 40, w: mid });
  });

  it('allows exactly 45 % of its own width past the left and right edges', () => {
    const w = 20;
    expect(clampSticky({ x: -CAP * w, y: 10, w }).x).toBeCloseTo(-CAP * w);
    expect(clampSticky({ x: 100 - w + CAP * w, y: 10, w }).x).toBeCloseTo(100 - w + CAP * w);
  });

  it('pulls a sticky that lies further out back to the 45 % line', () => {
    const w = 20;
    expect(clampSticky({ x: -50, y: 10, w }).x).toBeCloseTo(-CAP * w);
    expect(clampSticky({ x: 150, y: 10, w }).x).toBeCloseTo(100 - w + CAP * w);
  });

  it('measures the vertical overhang against its own height, not the width', () => {
    const w = 30;
    const h = stickyHeightPct(w);
    expect(clampSticky({ x: 10, y: -80, w }).y).toBeCloseTo(-CAP * h);
    expect(clampSticky({ x: 10, y: 180, w }).y).toBeCloseTo(100 - h + CAP * h);
  });

  it('keeps the width inside the catalog limits', () => {
    expect(clampSticky({ x: 10, y: 10, w: 1 }).w).toBe(sticky.minW);
    expect(clampSticky({ x: 10, y: 10, w: 99 }).w).toBe(sticky.maxW);
  });

  it('re-clamps the position when a wider width would push it past the cap', () => {
    const { x, w } = clampSticky({ x: 100 - 12 + CAP * 12, y: 10, w: sticky.maxW });
    expect(x + w - 100).toBeLessThanOrEqual(CAP * w + 1e-9);
  });
});

describe('edge markers', () => {
  const kinds = ['ribbon', 'tab'] as const;

  it.each(kinds)('%s sticks out past its edge by at most 45 % of its own depth', (kind) => {
    const { depth, overhang } = MARKER_SIZES[kind];
    expect(overhang / depth).toBeLessThanOrEqual(CAP);
    expect(overhang).toBeGreaterThanOrEqual(0);
  });

  it.each(kinds)('%s box on each edge overhangs only outward, within the cap', (kind) => {
    for (const edge of ['top', 'right', 'bottom', 'left'] as const) {
      const box = edgeBox(kind, edge, 50);
      const past = {
        top: -box.y,
        left: -box.x,
        right: box.x + box.w - PAGE_W,
        bottom: box.y + box.h - PAGE_H,
      }[edge];
      const depth = edge === 'top' || edge === 'bottom' ? box.h : box.w;
      expect(past).toBeGreaterThanOrEqual(0);
      expect(past).toBeLessThanOrEqual(CAP * depth + 1e-9);
    }
  });

  it('centres the marker on its offset along the edge', () => {
    const top = edgeBox('ribbon', 'top', 50);
    expect(top.x + top.w / 2).toBeCloseTo(PAGE_W / 2);
    const right = edgeBox('tab', 'right', 25);
    expect(right.y + right.h / 2).toBeCloseTo(PAGE_H * 0.25);
  });

  it('keeps the whole marker within the page along its edge', () => {
    expect(clampOffset('tab', 'right', -20)).toBeGreaterThan(0);
    expect(clampOffset('tab', 'right', 140)).toBeLessThan(100);
    const lo = edgeBox('tab', 'right', clampOffset('tab', 'right', 0));
    expect(lo.y).toBeGreaterThanOrEqual(-1e-9);
    const hi = edgeBox('tab', 'right', clampOffset('tab', 'right', 100));
    expect(hi.y + hi.h).toBeLessThanOrEqual(PAGE_H + 1e-9);
    expect(clampOffset('tab', 'top', 50)).toBe(50);
  });
});

describe('sliding along and between edges', () => {
  it('picks the edge nearest to a point in page percent', () => {
    expect(nearestEdge({ x: 50, y: 4 })).toBe('top');
    expect(nearestEdge({ x: 97, y: 50 })).toBe('right');
    expect(nearestEdge({ x: 50, y: 96 })).toBe('bottom');
    expect(nearestEdge({ x: 3, y: 50 })).toBe('left');
  });

  it('a drag near another edge moves the marker there, at the matching offset', () => {
    const slid = slideEdgeMarker('tab', { x: 96, y: 40 });
    expect(slid.edge).toBe('right');
    expect(slid.offset).toBeCloseTo(40, 0);
    expect(slideEdgeMarker('ribbon', { x: 30, y: 2 })).toMatchObject({ edge: 'top' });
  });

  it('a drag far outside the page still lands on an edge with a valid offset', () => {
    const slid = slideEdgeMarker('ribbon', { x: -300, y: 900 });
    expect(['left', 'bottom']).toContain(slid.edge);
    expect(slid.offset).toBeGreaterThanOrEqual(0);
    expect(slid.offset).toBeLessThanOrEqual(100);
  });
});

describe('resizeSticky', () => {
  const base = { x: 20, y: 20, w: 20 };
  const leafPx = PAGE_W;

  it('grows by the pointer travel along the sticky, as a share of the page width', () => {
    const grown = resizeSticky(base, 0, 24.6, 24.6, leafPx);
    expect(grown.w).toBeCloseTo(20 + (24.6 / leafPx) * 100);
  });

  it('follows the rotated axis: a quarter turn swaps which direction grows it', () => {
    const grown = resizeSticky(base, 90, 24.6, 0, leafPx);
    expect(grown.w).toBeLessThan(base.w);
  });

  it('stays between the catalog minimum and maximum', () => {
    expect(resizeSticky(base, 0, 9999, 9999, leafPx).w).toBe(sticky.maxW);
    expect(resizeSticky(base, 0, -9999, -9999, leafPx).w).toBe(sticky.minW);
  });
});

describe('nudgeMarker', () => {
  const stickyMarker = { id: 's', kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 20, rotation: 0, text: '', tint: 'butter' } as JournalMarker;
  const tab = { id: 't', kind: 'tab', anchor: { frontMatter: 'cover' }, edge: 'right', offset: 40, colour: 'navy' } as JournalMarker;
  const top = { ...tab, edge: 'top' } as JournalMarker;

  it('moves a sticky on both axes and clamps it', () => {
    expect(nudgeMarker(stickyMarker, 1, -1, 2)).toMatchObject({ x: 12, y: 8 });
    expect(nudgeMarker({ ...stickyMarker, x: -CAP * 20 }, -1, 0, 2).x).toBeCloseTo(-CAP * 20);
  });

  it('slides an edge marker along its edge only', () => {
    expect(nudgeMarker(tab, 1, 1, 2)).toMatchObject({ offset: 42 });
    expect(nudgeMarker(top, 1, 1, 2)).toMatchObject({ offset: 42 });
    expect(nudgeMarker(top, 0, 1, 2)).toEqual({ offset: 40 });
  });
});
