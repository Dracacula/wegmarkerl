import { describe, expect, it } from 'vitest';
import {
  ELEMENT_SIZE_BOUNDS,
  MAX_HISTORY,
  applyCornerResize,
  applyDrag,
  applyNoteEdgeResize,
  applySpreadCornerResize,
  applySpreadDrag,
  bringForward,
  bringToFront,
  canRedo,
  canUndo,
  clampElementToPage,
  computeNoteAutoGrowHeight,
  computePinchTwistDelta,
  createHistory,
  getNoteRuledLineHeightPct,
  nudgeRotation,
  pushHistory,
  redoHistory,
  resolveSpreadPageOwnership,
  sendBackward,
  sendToBack,
  snapRotation,
  undoHistory,
} from './canvasTransform';
import {
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  PAGE_HEIGHT,
  type JournalElement,
  type NoteElement,
  type PhotoElement,
  type StopsElement,
} from './journalDocument';

function makePhoto(overrides: Partial<PhotoElement> = {}): PhotoElement {
  return {
    id: 'photo-1',
    type: 'photo',
    x: 20,
    y: 20,
    w: 40,
    h: 30,
    rotation: 0,
    zIndex: 1,
    attachmentId: 'att-1',
    frame: 'polaroid',
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteElement> = {}): NoteElement {
  return {
    id: 'note-1',
    type: 'note',
    x: 10,
    y: 50,
    w: 50,
    h: 25,
    rotation: 0,
    zIndex: 2,
    text: 'Day 1 notes',
    fontScale: 1.0,
    ...overrides,
  };
}

describe('clampElementToPage and applyDrag', () => {
  it('enforces per-type min/max bounds and keeps >= 12% reachable on all edges', () => {
    const photoBounds = ELEMENT_SIZE_BOUNDS.photo;
    const tooSmall = clampElementToPage({ x: 10, y: 10, w: 2, h: 3 }, 'photo');
    expect(tooSmall.w).toBe(photoBounds.minW);
    expect(tooSmall.h).toBe(photoBounds.minH);

    const tooLarge = clampElementToPage({ x: 0, y: 0, w: 120, h: 120 }, 'photo');
    expect(tooLarge.w).toBe(photoBounds.maxW);
    expect(tooLarge.h).toBe(photoBounds.maxH);

    // Drag far off left/top: at least 12% of w/h must remain inside [0, 100]
    const offTopLeft = clampElementToPage(
      { x: -100, y: -100, w: 40, h: 30 },
      'photo'
    );
    expect(offTopLeft.x + offTopLeft.w).toBeCloseTo(40 * 0.12, 3);
    expect(offTopLeft.y + offTopLeft.h).toBeCloseTo(30 * 0.12, 3);

    // Drag far off right/bottom: at least 12% of w/h must remain inside [0, 100]
    const offBottomRight = clampElementToPage(
      { x: 200, y: 200, w: 40, h: 30 },
      'photo'
    );
    expect(100 - offBottomRight.x).toBeCloseTo(40 * 0.12, 3);
    expect(100 - offBottomRight.y).toBeCloseTo(30 * 0.12, 3);
  });

  it('applies drag immutably and clamps to reachable page edges', () => {
    const photo = makePhoto({ x: 20, y: 30, w: 40, h: 30 });
    const moved = applyDrag(photo, 15, -10);
    expect(moved.x).toBe(35);
    expect(moved.y).toBe(20);
    expect(photo.x).toBe(20); // original not mutated

    const clamped = applyDrag(photo, 200, -200);
    expect(clamped.x).toBeCloseTo(100 - 40 * 0.12, 3);
    expect(clamped.y).toBeCloseTo(-(30 * 0.88), 3);
  });
});

describe('applyCornerResize', () => {
  it('scales aspect-locked photo proportionally around all four opposite anchor corners', () => {
    const start = makePhoto({ x: 20, y: 20, w: 40, h: 30 });
    const aspect = start.w / start.h;

    // SE: top-left (20, 20) stays anchored
    const se = applyCornerResize(start, 'se', 20, 0);
    expect(se.x).toBe(20);
    expect(se.y).toBe(20);
    expect(se.w).toBeCloseTo(60, 2);
    expect(se.h).toBeCloseTo(45, 2);
    expect(se.w / se.h).toBeCloseTo(aspect, 3);

    // NW: bottom-right (60, 50) stays anchored
    const nw = applyCornerResize(start, 'nw', -10, 0);
    expect(nw.x + nw.w).toBeCloseTo(60, 2);
    expect(nw.y + nw.h).toBeCloseTo(50, 2);
    expect(nw.w).toBeCloseTo(50, 2);
    expect(nw.h).toBeCloseTo(37.5, 2);
    expect(nw.w / nw.h).toBeCloseTo(aspect, 3);

    // NE: bottom-left (20, 50) stays anchored
    const ne = applyCornerResize(start, 'ne', 10, 0);
    expect(ne.x).toBeCloseTo(20, 2);
    expect(ne.y + ne.h).toBeCloseTo(50, 2);
    expect(ne.w / ne.h).toBeCloseTo(aspect, 3);

    // SW: top-right (60, 20) stays anchored
    const sw = applyCornerResize(start, 'sw', -10, 0);
    expect(sw.x + sw.w).toBeCloseTo(60, 2);
    expect(sw.y).toBeCloseTo(20, 2);
    expect(sw.w / sw.h).toBeCloseTo(aspect, 3);
  });

  it('preserves aspect ratio even when shrinking or growing to min/max bounds', () => {
    const start = makePhoto({ x: 20, y: 20, w: 40, h: 30 });
    const aspect = start.w / start.h;

    const shrunk = applyCornerResize(start, 'se', -100, -100);
    expect(shrunk.w).toBeGreaterThanOrEqual(ELEMENT_SIZE_BOUNDS.photo.minW);
    expect(shrunk.h).toBeGreaterThanOrEqual(ELEMENT_SIZE_BOUNDS.photo.minH);
    expect(shrunk.w / shrunk.h).toBeCloseTo(aspect, 3);

    const grown = applyCornerResize(start, 'se', 200, 200);
    expect(grown.w).toBeLessThanOrEqual(ELEMENT_SIZE_BOUNDS.photo.maxW);
    expect(grown.h).toBeLessThanOrEqual(ELEMENT_SIZE_BOUNDS.photo.maxH);
    expect(grown.w / grown.h).toBeCloseTo(aspect, 3);
  });

  it('scales note w, h, and fontScale proportionally and clamps fontScale to [0.65, 1.85]', () => {
    const note = makeNote({ x: 10, y: 20, w: 50, h: 25, fontScale: 1.0 });

    const scaledUp = applyCornerResize(note, 'se', 15, 0);
    expect(scaledUp.w).toBeCloseTo(65, 2);
    expect(scaledUp.h).toBeCloseTo(32.5, 2);
    expect(scaledUp.fontScale).toBeCloseTo(1.3, 2);

    // Extreme scale-up clamps fontScale at MAX_FONT_SCALE (1.85)
    const maxNote = applyCornerResize(
      makeNote({ x: 5, y: 5, w: 40, h: 20, fontScale: 1.4 }),
      'se',
      50,
      0
    );
    expect(maxNote.fontScale).toBe(MAX_FONT_SCALE);

    // Extreme scale-down clamps fontScale at MIN_FONT_SCALE (0.65)
    const minNote = applyCornerResize(
      makeNote({ x: 10, y: 10, w: 60, h: 30, fontScale: 0.9 }),
      'se',
      -50,
      0
    );
    expect(minNote.fontScale).toBe(MIN_FONT_SCALE);
  });

  it('allows free 2D corner resize for stops containers within bounds', () => {
    const stops: StopsElement = {
      id: 'stops-1',
      type: 'stops',
      x: 10,
      y: 10,
      w: 50,
      h: 25,
      rotation: 0,
      zIndex: 1,
      scope: 'all',
    };

    const resized = applyCornerResize(stops, 'se', 20, -5);
    expect(resized.w).toBe(70);
    expect(resized.h).toBe(20);
  });
});

describe('applyNoteEdgeResize and computeNoteAutoGrowHeight', () => {
  it('resizes Note edges without changing fontScale and enforces min readable bounds', () => {
    const note = makeNote({ x: 20, y: 30, w: 50, h: 24, fontScale: 1.25 });

    const east = applyNoteEdgeResize(note, 'e', 15, 99);
    expect(east.w).toBe(65);
    expect(east.h).toBe(24);
    expect(east.x).toBe(20);
    expect(east.fontScale).toBe(1.25);

    const west = applyNoteEdgeResize(note, 'w', 10, 0);
    expect(west.w).toBe(40);
    expect(west.x).toBe(30); // right edge 70 stays anchored
    expect(west.fontScale).toBe(1.25);

    const south = applyNoteEdgeResize(note, 's', 99, 12);
    expect(south.h).toBe(36);
    expect(south.w).toBe(50);
    expect(south.y).toBe(30);
    expect(south.fontScale).toBe(1.25);

    const north = applyNoteEdgeResize(note, 'n', 0, 10);
    expect(north.h).toBe(14);
    expect(north.y).toBe(40); // bottom edge 54 stays anchored
    expect(north.fontScale).toBe(1.25);

    // Enforces minimum readable width/height
    const minW = applyNoteEdgeResize(note, 'e', -100, 0);
    expect(minW.w).toBe(ELEMENT_SIZE_BOUNDS.note.minW);
    const minH = applyNoteEdgeResize(note, 's', 0, -100);
    expect(minH.h).toBe(ELEMENT_SIZE_BOUNDS.note.minH);
  });

  it('auto-grows note height in whole ruled-line increments up to 94 - y and never shrinks', () => {
    const note = makeNote({ y: 52, h: 28, fontScale: 1.0 });
    const lineStepPct = getNoteRuledLineHeightPct(1.0);
    const currentBoxPx = (note.h / 100) * PAGE_HEIGHT;

    // Content shorter than current box -> never shrinks
    expect(computeNoteAutoGrowHeight(note, currentBoxPx - 40, PAGE_HEIGHT)).toBe(28);
    expect(computeNoteAutoGrowHeight(note, currentBoxPx, PAGE_HEIGHT)).toBe(28);

    // Overflows by half a line -> grows by exactly 1 whole ruled line
    const oneLinePx = (lineStepPct / 100) * PAGE_HEIGHT;
    const grownOne = computeNoteAutoGrowHeight(
      note,
      currentBoxPx + oneLinePx * 0.4,
      PAGE_HEIGHT
    );
    expect(grownOne).toBeCloseTo(28 + lineStepPct, 2);

    // Overflows by 2.2 lines -> grows by exactly 3 whole ruled lines
    const grownThree = computeNoteAutoGrowHeight(
      note,
      currentBoxPx + oneLinePx * 2.2,
      PAGE_HEIGHT
    );
    expect(grownThree).toBeCloseTo(28 + lineStepPct * 3, 2);

    // Huge content caps cleanly at 94 - y (42%)
    const capped = computeNoteAutoGrowHeight(note, PAGE_HEIGHT * 1.5, PAGE_HEIGHT);
    expect(capped).toBe(42);

    // Invalid pageHeightPx returns current height safely
    expect(computeNoteAutoGrowHeight(note, 300, 0)).toBe(28);
  });

  it('scales auto-grow line step with fontScale', () => {
    const note = makeNote({ y: 20, h: 20, fontScale: 1.5 });
    const lineStep = getNoteRuledLineHeightPct(1.5);
    const boxPx = (20 / 100) * PAGE_HEIGHT;

    const grown = computeNoteAutoGrowHeight(note, boxPx + 5, PAGE_HEIGHT);
    expect(grown).toBeCloseTo(20 + lineStep, 2);
  });
});

describe('snapRotation and nudgeRotation', () => {
  it('wraps to [-180, 180] and snaps within +/-3 degrees of key angles', () => {
    expect(snapRotation(2.5)).toBe(0);
    expect(snapRotation(-3)).toBe(0);
    expect(snapRotation(3.5)).toBe(3.5);

    expect(snapRotation(13)).toBe(15);
    expect(snapRotation(-17.5)).toBe(-15);
    expect(snapRotation(43)).toBe(45);
    expect(snapRotation(-47.5)).toBe(-45);
    expect(snapRotation(88)).toBe(90);
    expect(snapRotation(-92)).toBe(-90);
    expect(snapRotation(178)).toBe(180);
    expect(snapRotation(-178)).toBe(-180);

    // Wrapping past 360 / -360
    expect(snapRotation(362)).toBe(0);
    expect(snapRotation(181)).toBe(-180);
    expect(snapRotation(-181)).toBe(180);
  });

  it('bypasses snapping when disableSnap is true', () => {
    expect(snapRotation(2.5, true)).toBe(2.5);
    expect(snapRotation(89, true)).toBe(89);
    expect(snapRotation(362, true)).toBe(2);
  });

  it('nudges cleanly by fine increments without magnetic snapping', () => {
    expect(nudgeRotation(0, 5)).toBe(5);
    expect(nudgeRotation(0, -5)).toBe(-5);
    expect(nudgeRotation(178, 5)).toBe(-177);
    expect(nudgeRotation(-178, -5)).toBe(177);
  });
});

describe('computePinchTwistDelta', () => {
  it('computes scale ratio, rotation delta, and center shift accurately', () => {
    // 2x pinch zoom around origin
    const zoom = computePinchTwistDelta(
      { x: -10, y: 0 },
      { x: 10, y: 0 },
      { x: -20, y: 0 },
      { x: 20, y: 0 }
    );
    expect(zoom).toEqual({
      scaleRatio: 2,
      rotationDeltaDeg: 0,
      centerDx: 0,
      centerDy: 0,
    });

    // +90 degree clockwise rotation (screen coordinates: +y is down)
    const twist = computePinchTwistDelta(
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 10, y: -10 },
      { x: 10, y: 10 }
    );
    expect(twist.scaleRatio).toBe(1);
    expect(twist.rotationDeltaDeg).toBe(90);
    expect(twist.centerDx).toBe(0);
    expect(twist.centerDy).toBe(0);

    // Branch cut crossing across +/-180 deg (+20 deg twist, not -340 deg)
    const rad170 = (170 * Math.PI) / 180;
    const radNeg170 = (-170 * Math.PI) / 180;
    const branchCut = computePinchTwistDelta(
      { x: 0, y: 0 },
      { x: Math.cos(rad170) * 100, y: Math.sin(rad170) * 100 },
      { x: 0, y: 0 },
      { x: Math.cos(radNeg170) * 100, y: Math.sin(radNeg170) * 100 }
    );
    expect(branchCut.rotationDeltaDeg).toBeCloseTo(20, 1);

    // Translation + degenerate zero-distance guard
    const degenerate = computePinchTwistDelta(
      { x: 10, y: 10 },
      { x: 10, y: 10 },
      { x: 25, y: 15 },
      { x: 25, y: 15 }
    );
    expect(degenerate).toEqual({
      scaleRatio: 1,
      rotationDeltaDeg: 0,
      centerDx: 15,
      centerDy: 5,
    });
  });
});

describe('layer ordering helpers', () => {
  const sampleElements = (): JournalElement[] => [
    makePhoto({ id: 'a', zIndex: 10 }),
    makePhoto({ id: 'b', zIndex: 20 }),
    makePhoto({ id: 'c', zIndex: 50 }),
  ];

  it('re-normalizes zIndex to 1..N across bringForward, sendBackward, bringToFront, sendToBack', () => {
    const start = sampleElements();

    const fwd = bringForward(start, 'a');
    expect(fwd.map((e) => [e.id, e.zIndex])).toEqual([
      ['a', 2],
      ['b', 1],
      ['c', 3],
    ]);
    // Input remains unmutated
    expect(start[0].zIndex).toBe(10);

    const back = sendBackward(start, 'c');
    expect(back.map((e) => [e.id, e.zIndex])).toEqual([
      ['a', 1],
      ['b', 3],
      ['c', 2],
    ]);

    const front = bringToFront(start, 'a');
    expect(front.map((e) => [e.id, e.zIndex])).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 2],
    ]);

    const bottom = sendToBack(start, 'c');
    expect(bottom.map((e) => [e.id, e.zIndex])).toEqual([
      ['a', 2],
      ['b', 3],
      ['c', 1],
    ]);
  });

  it('handles edge cases cleanly when already at front/back or id missing', () => {
    const start = sampleElements();
    expect(bringForward(start, 'c').map((e) => e.zIndex)).toEqual([1, 2, 3]);
    expect(sendBackward(start, 'a').map((e) => e.zIndex)).toEqual([1, 2, 3]);
    expect(bringToFront(start, 'unknown').map((e) => e.zIndex)).toEqual([1, 2, 3]);
  });
});

describe('bounded undo/redo history stack', () => {
  it('supports push, undo, redo, branch clearing, and MAX_HISTORY bound', () => {
    let h = createHistory(0);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);

    // No-op on identical value or empty undo/redo
    expect(pushHistory(h, 0)).toBe(h);
    expect(undoHistory(h)).toBe(h);
    expect(redoHistory(h)).toBe(h);

    h = pushHistory(h, 1);
    h = pushHistory(h, 2);
    expect(h.present).toBe(2);
    expect(canUndo(h)).toBe(true);
    expect(canRedo(h)).toBe(false);

    h = undoHistory(h);
    expect(h.present).toBe(1);
    expect(canRedo(h)).toBe(true);

    h = redoHistory(h);
    expect(h.present).toBe(2);

    // Pushing after undo clears future branch
    h = undoHistory(h);
    h = pushHistory(h, 99);
    expect(h.present).toBe(99);
    expect(canRedo(h)).toBe(false);

    // Enforces MAX_HISTORY cap (40)
    let bounded = createHistory(0);
    for (let i = 1; i <= MAX_HISTORY + 15; i += 1) {
      bounded = pushHistory(bounded, i);
    }
    expect(bounded.past).toHaveLength(MAX_HISTORY);
    expect(bounded.past[0]).toBe(15);
    expect(bounded.present).toBe(MAX_HISTORY + 15);
  });
});

describe('spread-wide drag and fold crossing', () => {
  it('moves freely across the center fold (x=100) without jumping and transfers page ownership cleanly', () => {
    const startPhoto = makePhoto({ x: 60, y: 20, w: 30, h: 25 });
    // Drag across the fold into right page (60 + 50 = 110 -> center 125 >= 100)
    const moved = applySpreadDrag(startPhoto.x, startPhoto.y, startPhoto.w, startPhoto.h, 50, 5, 200);
    expect(moved.spreadX).toBe(110);
    expect(moved.y).toBe(25);

    const ownership = resolveSpreadPageOwnership(moved.spreadX, startPhoto.w, true);
    expect(ownership).toEqual({ side: 'right', pageX: 10 });

    // Straddling element with center just left of fold stays on left page with x+w > 100
    const straddleLeft = resolveSpreadPageOwnership(84, 30, true);
    expect(straddleLeft).toEqual({ side: 'left', pageX: 84 });

    // Straddling element with center just right of fold transfers to right page with negative x (exact same screen pixel)
    const straddleRight = resolveSpreadPageOwnership(86, 30, true);
    expect(straddleRight).toEqual({ side: 'right', pageX: -14 });
    expect(100 + straddleRight.pageX).toBe(86);
  });

  it('supports resizing panoramic elements smoothly across the spread up to max spread width', () => {
    const photo = makePhoto({ x: 70, y: 20, w: 40, h: 30 });
    const resized = applySpreadCornerResize(photo, 70, 'se', 80, 40, 200);
    expect(resized.element.w).toBeGreaterThan(100);
    expect(resized.element.w).toBeLessThanOrEqual(192);
  });
});
