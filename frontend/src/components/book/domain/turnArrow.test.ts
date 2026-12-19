import { describe, expect, it } from 'vitest';
import { turnArrowPlacement, turnArrowAllowed } from './turnArrow';

const BOX = { left: 100, top: 50, width: 400, height: 600 };
const CFG = { near: 72, inset: 8, size: 40 };
const at = (side: 'prev' | 'next', x: number, y: number) => turnArrowPlacement({ side, pointer: { x, y }, box: BOX, ...CFG });

describe('turnArrowPlacement', () => {
  it('is near exactly 72 px from the outer edge, not at 73', () => {
    expect(at('next', 500 - 72, 300).near).toBe(true);
    expect(at('next', 500 - 73, 300).near).toBe(false);
    expect(at('prev', 100 + 72, 300).near).toBe(true);
    expect(at('prev', 100 + 73, 300).near).toBe(false);
  });

  it('measures prev from the left edge and next from the right edge only', () => {
    expect(at('next', 120, 300).near).toBe(false);
    expect(at('prev', 480, 300).near).toBe(false);
  });

  it('is not near when the pointer is outside the page', () => {
    expect(at('next', 501, 300).near).toBe(false);
    expect(at('prev', 99, 300).near).toBe(false);
    expect(at('next', 480, 49).near).toBe(false);
    expect(at('next', 480, 651).near).toBe(false);
  });

  it('sits 8 px inside the outer edge', () => {
    expect(at('next', 480, 300).left).toBe(400 - 8 - 40);
    expect(at('prev', 120, 300).left).toBe(8);
  });

  it('follows the pointer vertically and stays inside the page', () => {
    expect(at('next', 480, 300).top).toBe(250 - 20);
    expect(at('next', 480, 52).top).toBe(8);
    expect(at('next', 480, 649).top).toBe(600 - 8 - 40);
  });
});

describe('turnArrowAllowed', () => {
  it('is off while an element is selected or text is edited', () => {
    expect(turnArrowAllowed({ hasSelection: false, isEditingText: false })).toBe(true);
    expect(turnArrowAllowed({ hasSelection: true, isEditingText: false })).toBe(false);
    expect(turnArrowAllowed({ hasSelection: false, isEditingText: true })).toBe(false);
  });
});
