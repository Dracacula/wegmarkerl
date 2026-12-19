import { describe, expect, it } from 'vitest';
import { EDGE_TAP_PX } from '../config/motion';
import { RIBBON } from '../config/shell';
import { phoneRibbonHit } from './ribbonPlacement';

describe('phoneRibbonHit', () => {
  it.each([280, 320, 344, 384, 450, 600])('at a page %i px wide the 44 px target sits in the middle third, clear of both edge-tap zones', (pageW) => {
    const hit = phoneRibbonHit(pageW);
    expect(hit.right - hit.left).toBeCloseTo(RIBBON.phone.hit, 6);
    expect(hit.left).toBeGreaterThanOrEqual(pageW / 3);
    expect(hit.right).toBeLessThanOrEqual((2 * pageW) / 3);
    expect(hit.left).toBeGreaterThanOrEqual(EDGE_TAP_PX);
    expect(hit.right).toBeLessThanOrEqual(pageW - EDGE_TAP_PX);
  });
});
