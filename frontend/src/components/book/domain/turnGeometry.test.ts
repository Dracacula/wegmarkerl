import { describe, expect, it } from 'vitest';
import { FLAT_FOLD, backClip, coverSlideOffset, backMatrix, clampCorner, foldLine, foldWindow, followShare, frontClip, shouldComplete, turnFlatness, turnRelief, type Point } from './turnGeometry';

const PAGE = { w: 492, h: 664 };
const area = (poly: readonly Point[]) =>
  Math.abs(poly.reduce((sum, p, i) => sum + p.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * p.y, 0)) / 2;
const apply = (m: readonly number[], p: Point): Point => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });

describe('turnGeometry', () => {
  it('clampCorner keeps the corner within page width of the hinge', () => {
    const hinge = { x: 0, y: 300 };
    for (const p of [{ x: -2000, y: 300 }, { x: 900, y: -400 }, { x: 10, y: 5000 }, { x: 100, y: 310 }]) {
      const c = clampCorner(p, hinge, PAGE);
      expect(Math.hypot(c.x - hinge.x, c.y - hinge.y)).toBeLessThanOrEqual(PAGE.w + 1e-6);
    }
    expect(clampCorner({ x: 100, y: 310 }, hinge, PAGE)).toEqual({ x: 100, y: 310 });
  });

  it('frontClip plus the mirrored back covers the page with no gap', () => {
    const pageArea = PAGE.w * PAGE.h;
    const origin = { x: PAGE.w, y: PAGE.h };
    for (const corner of [{ x: 300, y: 600 }, { x: 40, y: 500 }, { x: -200, y: 664 }, { x: 460, y: 640 }]) {
      const fold = foldLine(corner, origin);
      const front = area(frontClip(fold, PAGE));
      const back = area(backClip(fold, PAGE));
      expect(Math.abs(front + back - pageArea) / pageArea).toBeLessThan(0.005);
    }
  });

  it('shouldComplete by progress > 0.5 or fast flick', () => {
    expect(shouldComplete(0.6, 0)).toBe(true);
    expect(shouldComplete(0.4, 0)).toBe(false);
    expect(shouldComplete(0.2, 0.8)).toBe(true);
    expect(shouldComplete(0.9, -0.8)).toBe(false);
  });

  it('backMatrix is an involution across the fold', () => {
    const fold = foldLine({ x: 120, y: 540 }, { x: PAGE.w, y: PAGE.h });
    const m = backMatrix(fold);
    for (const p of [{ x: 10, y: 20 }, { x: 400, y: 650 }, { x: -30, y: 5 }]) {
      const twice = apply(m, apply(m, p));
      expect(twice.x).toBeCloseTo(p.x, 6);
      expect(twice.y).toBeCloseTo(p.y, 6);
    }
    expect(apply(m, fold.a).x).toBeCloseTo(fold.a.x, 6);
    expect(apply(m, fold.a).y).toBeCloseTo(fold.a.y, 6);
  });

  it('coverSlideOffset: closed board sits half a page left of the open layout, open board at rest', () => {
    expect(coverSlideOffset(0, -180, PAGE.w)).toBe(-PAGE.w / 2);
    expect(Math.abs(coverSlideOffset(-180, -180, PAGE.w))).toBe(0);
    expect(coverSlideOffset(-90, -180, PAGE.w)).toBe(-PAGE.w / 4);
  });
});

describe('the end of a turn', () => {
  it('lands flat: no depth or turn shading left, page shading and edges fully in', () => {
    expect(turnRelief(1)).toBe(0);
    expect(turnFlatness(1)).toBe(1);
  });
  it('starts flat too, so nothing jumps when a turn begins or a drag is cancelled', () => {
    expect(turnRelief(0)).toBe(0);
    expect(turnFlatness(0)).toBe(0);
  });
  it('flattens only over the last 30% of the swing', () => {
    expect(turnFlatness(0.7)).toBe(0);
    expect(turnFlatness(0.85)).toBeCloseTo(0.5, 6);
    expect(turnRelief(0.5)).toBe(1);
    expect(turnRelief(0.15)).toBeCloseTo(0.5, 6);
    expect(turnRelief(0.85)).toBeCloseTo(0.5, 6);
  });
  it('stays in range beyond the ends', () => {
    expect(turnFlatness(1.2)).toBe(1);
    expect(turnRelief(-0.2)).toBe(0);
  });
});

describe('foldWindow', () => {
  const at = (m: readonly number[], p: Point): Point => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
  const page = { w: 492, h: 664 };
  const corners: Point[] = [{ x: 0, y: 0 }, { x: 492, y: 0 }, { x: 492, y: 664 }, { x: 0, y: 664 }];
  const reach = 2 * (page.w + page.h);
  const inside = (p: Point) => p.x >= -1e-6 && p.x <= reach + 1e-6 && p.y >= -1e-6 && p.y <= reach + 1e-6;

  it.each([{ x: 100, y: 600 }, { x: -480, y: 640 }, { x: 300, y: 40 }, { x: 490, y: 663 }])('shows exactly the lying part of the page for a corner held at %o', (held) => {
    const fold = foldLine(held, { x: 492, y: held.y < 300 ? 0 : 664 });
    const { toSheet, fromSheet } = foldWindow(fold, reach);
    for (const p of [{ x: 0, y: 0 }, { x: 200, y: 300 }]) {
      const back = at(toSheet, at(fromSheet, p));
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }
    for (const p of frontClip(fold, page)) expect(inside(at(fromSheet, p))).toBe(true);
    for (const p of backClip(fold, page).filter((q) => corners.some((c) => c.x === q.x && c.y === q.y))) expect(inside(at(fromSheet, p))).toBe(false);
  });

  it('holds the lifted part, turned over, on the same side as the part still lying', () => {
    const fold = foldLine({ x: 60, y: 620 }, { x: 492, y: 664 });
    const { fromSheet } = foldWindow(fold, reach);
    for (const p of backClip(fold, page)) expect(inside(at(fromSheet, at(backMatrix(fold), p)))).toBe(true);
  });

  it('shows the whole page while nothing is lifted', () => {
    const { fromSheet } = foldWindow(FLAT_FOLD(page), reach);
    for (const p of corners) expect(inside(at(fromSheet, p))).toBe(true);
  });
});

describe('followShare', () => {
  it('closes the same gap in the same time at any refresh rate', () => {
    expect(1 - (1 - followShare(1000 / 120)) ** 2).toBeCloseTo(followShare(1000 / 60), 9);
  });
  it('stays within two frames of the finger at 60 Hz', () => {
    expect(1 - (1 - followShare(1000 / 60)) ** 2).toBeGreaterThan(0.8);
  });
});
