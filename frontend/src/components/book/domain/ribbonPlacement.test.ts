import { describe, expect, it } from 'vitest';
import { EDGE_TAP_PX } from '../config/motion';
import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { movedRibbonX, phoneRibbonHit, shownRibbonPct } from './ribbonPlacement';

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

const pct = (units: number) => (units / PAGE_W) * 100;

describe('the ribbon position', () => {
  it('rests spine + 22 when absent on the desk, and at the phone default on one page', () => {
    expect(shownRibbonPct(undefined, 'spread')).toBeCloseTo(pct(RIBBON.restPx), 2);
    expect(shownRibbonPct(undefined, 'cover')).toBeCloseTo(pct(RIBBON.restPx), 2);
    expect(shownRibbonPct(undefined, 'single')).toBeCloseTo(RIBBON.phone.x * 100, 6);
  });

  it('shows a left-page x at 100 + x on a single page and a right-page x as it is', () => {
    expect(shownRibbonPct(-30, 'single')).toBe(70);
    expect(shownRibbonPct(-30, 'cover')).toBe(70);
    expect(shownRibbonPct(30, 'single')).toBe(30);
    expect(shownRibbonPct(-30, 'spread')).toBe(-30);
  });

  it('stays inside the pages across the whole spread', () => {
    expect(movedRibbonX(50, 'spread', 500)).toBeCloseTo(pct(PAGE_W - RIBBON.edgePx - RIBBON.w), 2);
    expect(movedRibbonX(-50, 'spread', -500)).toBeCloseTo(-pct(PAGE_W - RIBBON.edgePx), 2);
  });

  it('never parks across the spine fold: a drag takes the nearer side, a nudge the side it heads for', () => {
    const left = -pct(RIBBON.w + RIBBON.foldPx);
    const right = pct(RIBBON.foldPx);
    expect(movedRibbonX(10, 'spread', -10)).toBeCloseTo(right, 2);
    expect(movedRibbonX(10, 'spread', -10, -1)).toBeCloseTo(left, 2);
    expect(movedRibbonX(-10, 'spread', 9, 1)).toBeCloseTo(right, 2);
  });

  it('keeps the page a single page shows: a left-page position stays negative', () => {
    expect(movedRibbonX(-30, 'single', 5)).toBe(-25);
    expect(movedRibbonX(30, 'single', 5)).toBe(35);
    expect(movedRibbonX(undefined, 'single', 100)).toBe(100 - RIBBON.phone.edgePct);
    expect(movedRibbonX(-30, 'single', -100)).toBe(RIBBON.phone.edgePct - 100);
  });
});
