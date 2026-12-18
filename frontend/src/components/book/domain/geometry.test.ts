import { describe, expect, it } from 'vitest';
import {
  applyCornerResize,
  applyDrag,
  applyNoteEdgeResize,
  bringForward,
  bringToFront,
  clampElementToPage,
  computeNoteAutoGrowHeight,
  computePinchTwistDelta,
  sendBackward,
  sendToBack,
  snapRotation,
  getNoteRuledLineHeightPct,
} from './geometry';
import type { NoteElement } from './chapterTypes';
import { note } from './fixtures.testutil';

const n = (extra = {}) => note('n', extra) as NoteElement;

describe('snapRotation', () => {
  it('snaps 13° → 15°, 88° → 90°, 40° stays 40°', () => {
    expect(snapRotation(13)).toBe(15);
    expect(snapRotation(88)).toBe(90);
    expect(snapRotation(-88)).toBe(-90);
    expect(snapRotation(2)).toBe(0);
    expect(snapRotation(40)).toBe(40);
    expect(snapRotation(45)).toBe(45);
    expect(snapRotation(178)).toBe(178);
  });
  it('does not snap when disabled', () => {
    expect(snapRotation(13, true)).toBe(13);
  });
});

describe('drag and clamp', () => {
  it('keeps at least 12 % of the element reachable on the page', () => {
    const moved = applyDrag(n(), 500, 500);
    expect(moved.x).toBeCloseTo(100 - 40 * 0.12, 3);
    expect(moved.y).toBeCloseTo(100 - 20 * 0.12, 3);
    const back = applyDrag(n(), -500, -500);
    expect(back.x).toBeCloseTo(-(40 * 0.88), 3);
  });
  it('applies per-type size bounds', () => {
    expect(clampElementToPage({ x: 0, y: 0, w: 1, h: 1 }, 'note')).toMatchObject({ w: 20, h: 10 });
  });
});

describe('resize', () => {
  it('scales a note proportionally with its font from the opposite corner', () => {
    const r = applyCornerResize(n(), 'se', 10, 0);
    expect(r.w).toBeCloseTo(50, 3);
    expect(r.x).toBe(10);
    expect(r.fontScale).toBeCloseTo(1.25, 3);
  });
  it('edge resize keeps the font scale and the opposite edge', () => {
    const r = applyNoteEdgeResize(n(), 'w', -10, 0);
    expect(r.w).toBe(50);
    expect(r.x).toBe(0);
    expect(r.fontScale).toBe(1);
  });
});

describe('computeNoteAutoGrowHeight', () => {
  it('never shrinks and ignores invalid measurements', () => {
    expect(computeNoteAutoGrowHeight(n(), 10, 664)).toBe(20);
    expect(computeNoteAutoGrowHeight(n(), NaN, 664)).toBe(20);
    expect(computeNoteAutoGrowHeight(n(), 100, 0)).toBe(20);
  });
  it('grows in whole ruled lines when text overflows', () => {
    const step = getNoteRuledLineHeightPct(1);
    const grown = computeNoteAutoGrowHeight(n(), 0.3 * 664, 664);
    expect(grown).toBeGreaterThan(20);
    expect((grown - 20) / step).toBeCloseTo(Math.round((grown - 20) / step), 2);
  });
  it('stops at the bottom margin', () => {
    expect(computeNoteAutoGrowHeight(n({ y: 80 }), 5 * 664, 664)).toBeLessThanOrEqual(20);
    expect(computeNoteAutoGrowHeight(n({ y: 50 }), 5 * 664, 664)).toBeCloseTo(44, 3);
  });
});

describe('pinch/twist', () => {
  it('reports scale and rotation', () => {
    const d = computePinchTwistDelta({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 20 });
    expect(d.scaleRatio).toBe(2);
    expect(d.rotationDeltaDeg).toBe(90);
  });
});

describe('z-order', () => {
  const els = [note('a', { zIndex: 1 }), note('b', { zIndex: 2 }), note('c', { zIndex: 3 })];
  const order = (l: { id: string; zIndex: number }[]) => [...l].sort((x, y) => x.zIndex - y.zIndex).map((e) => e.id);
  it('moves one step or to the ends', () => {
    expect(order(bringForward(els, 'a'))).toEqual(['b', 'a', 'c']);
    expect(order(sendBackward(els, 'c'))).toEqual(['a', 'c', 'b']);
    expect(order(bringToFront(els, 'a'))).toEqual(['b', 'c', 'a']);
    expect(order(sendToBack(els, 'c'))).toEqual(['c', 'a', 'b']);
  });
});
