import { describe, expect, it } from 'vitest';
import {
  pageRectToSpreadRect,
  resolveSpreadDropTarget,
  spreadRectToTargetPage,
} from './crossSpreadDrag';

describe('crossSpreadDrag geometry transforms', () => {
  it('maps left page coordinates into the left half of the full spread', () => {
    const spread = pageRectToSpreadRect('left', { x: 20, y: 15, w: 40, h: 30 });
    expect(spread).toEqual({ x: 10, y: 15, w: 20, h: 30 });
  });

  it('maps right page coordinates into the right half of the full spread', () => {
    const spread = pageRectToSpreadRect('right', { x: 20, y: 15, w: 40, h: 30 });
    expect(spread).toEqual({ x: 60, y: 15, w: 20, h: 30 });
  });

  it('allows an element to straddle the center spine continuously without clamping to a single page', () => {
    const straddling = pageRectToSpreadRect('left', { x: 85, y: 20, w: 30, h: 25 });
    expect(straddling.x).toBe(42.5);
    expect(straddling.x + straddling.w).toBe(57.5);
  });

  it('transfers ownership cleanly to the right page when center crosses spine', () => {
    const result = spreadRectToTargetPage({ x: 52, y: 25, w: 20, h: 24 }, true, true);
    expect(result.side).toBe('right');
    expect(result.rect.x).toBeCloseTo(4, 2);
    expect(result.rect.w).toBeCloseTo(40, 2);
    expect(result.rect.y).toBe(25);
    expect(result.rect.h).toBe(24);
  });

  it('transfers ownership cleanly to the left page when center crosses back left', () => {
    const result = spreadRectToTargetPage({ x: 25, y: 30, w: 18, h: 20 }, true, true);
    expect(result.side).toBe('left');
    expect(result.rect.x).toBeCloseTo(50, 2);
    expect(result.rect.w).toBeCloseTo(36, 2);
  });

  it('clamps to the only available side when the opposite page does not exist', () => {
    const leftOnly = spreadRectToTargetPage({ x: 60, y: 20, w: 20, h: 20 }, true, false);
    expect(leftOnly.side).toBe('left');
    expect(leftOnly.rect.x + leftOnly.rect.w).toBeLessThanOrEqual(100);

    const rightOnly = spreadRectToTargetPage({ x: 10, y: 20, w: 20, h: 20 }, false, true);
    expect(rightOnly.side).toBe('right');
    expect(rightOnly.rect.x).toBeGreaterThanOrEqual(0);
  });

  it('resolves client pointer drop coordinates onto either left or right page directly', () => {
    const spreadBounds = { left: 100, top: 50, width: 960, height: 640 };

    const leftDrop = resolveSpreadDropTarget(
      340,
      210,
      spreadBounds,
      { hasLeft: true, hasRight: true, isSinglePage: false }
    );
    expect(leftDrop).toEqual({ side: 'left', xPct: 50, yPct: 25 });

    const rightDrop = resolveSpreadDropTarget(
      820,
      370,
      spreadBounds,
      { hasLeft: true, hasRight: true, isSinglePage: false }
    );
    expect(rightDrop).toEqual({ side: 'right', xPct: 50, yPct: 50 });

    const outside = resolveSpreadDropTarget(
      20,
      20,
      spreadBounds,
      { hasLeft: true, hasRight: true, isSinglePage: false }
    );
    expect(outside).toBeNull();
  });
});
