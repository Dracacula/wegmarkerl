import { describe, expect, it } from 'vitest';
import { placeTooltip } from './tooltipPlacement';

const view = { w: 1000, h: 700 };
const base = { size: { w: 300, h: 40 }, viewport: view, gap: 8, margin: 8 };
const anchor = (left: number, top = 100, width = 90) => ({ left, top, right: left + width, bottom: top + 34 });

describe('placeTooltip', () => {
  it('sits beside the anchor, level with it, when there is room on the right', () => {
    expect(placeTooltip({ ...base, anchor: anchor(100) })).toEqual({ left: 198, top: 100 });
  });

  it('flips to the left of the anchor when the right side would leave the screen', () => {
    expect(placeTooltip({ ...base, anchor: anchor(700) })).toEqual({ left: 392, top: 100 });
  });

  it('goes under the anchor, inside the screen, on a narrow phone where neither side has room', () => {
    const phone = { ...base, viewport: { w: 375, h: 700 } };
    const placed = placeTooltip({ ...phone, anchor: anchor(150) });
    expect(placed.top).toBeGreaterThan(134);
    expect(placed.left).toBeGreaterThanOrEqual(8);
    expect(placed.left + 300).toBeLessThanOrEqual(375 - 8);
  });

  it('never leaves the screen at the bottom or the top', () => {
    expect(placeTooltip({ ...base, anchor: anchor(100, 690) }).top + 40).toBeLessThanOrEqual(700 - 8);
    expect(placeTooltip({ ...base, anchor: anchor(100, -20) }).top).toBeGreaterThanOrEqual(8);
  });
});
