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
  const left = { min: -pct(PAGE_W - RIBBON.edgePx), max: -pct(RIBBON.w + RIBBON.foldPx) };
  const right = { min: pct(RIBBON.foldPx), max: pct(PAGE_W - RIBBON.edgePx - RIBBON.w) };

  it('rests beside the spine on the page that is today, and at the phone default on one page', () => {
    expect(shownRibbonPct(undefined, 'right')).toBeCloseTo(pct(RIBBON.restPx), 2);
    expect(shownRibbonPct(undefined, 'left')).toBeCloseTo(-pct(RIBBON.restPx + RIBBON.w), 2);
    expect(shownRibbonPct(undefined, 'single')).toBeCloseTo(RIBBON.phone.x * 100, 6);
  });

  it('keeps its spot on the page when today changes sides', () => {
    expect(shownRibbonPct(-30, 'single')).toBe(70);
    expect(shownRibbonPct(-30, 'right')).toBe(70);
    expect(shownRibbonPct(-30, 'left')).toBe(-30);
    expect(shownRibbonPct(30, 'single')).toBe(30);
    expect(shownRibbonPct(30, 'right')).toBe(30);
    expect(shownRibbonPct(30, 'left')).toBe(-70);
  });

  it.each([-100, -99, -1, 0, 1, 99, 100])('never shows a saved %i on the neighbouring page or the fold', (x) => {
    expect(shownRibbonPct(x, 'left')).toBeGreaterThanOrEqual(left.min - 0.01);
    expect(shownRibbonPct(x, 'left')).toBeLessThanOrEqual(left.max + 0.01);
    expect(shownRibbonPct(x, 'right')).toBeGreaterThanOrEqual(right.min - 0.01);
    expect(shownRibbonPct(x, 'right')).toBeLessThanOrEqual(right.max + 0.01);
  });

  it('cannot be moved off the page that is today', () => {
    expect(movedRibbonX(50, 'right', 500)).toBeCloseTo(right.max, 2);
    expect(movedRibbonX(50, 'right', -500)).toBeCloseTo(right.min, 2);
    expect(movedRibbonX(-50, 'left', 500)).toBeCloseTo(left.max, 2);
    expect(movedRibbonX(-50, 'left', -500)).toBeCloseTo(left.min, 2);
    expect(movedRibbonX(undefined, 'left', -10)).toBeLessThan(0);
  });

  it('keeps the page a single page shows: a left-page position stays negative', () => {
    expect(movedRibbonX(-30, 'single', 5)).toBe(-25);
    expect(movedRibbonX(30, 'single', 5)).toBe(35);
    expect(movedRibbonX(undefined, 'single', 100)).toBe(100 - RIBBON.phone.edgePct);
    expect(movedRibbonX(-30, 'single', -100)).toBe(RIBBON.phone.edgePct - 100);
  });
});
