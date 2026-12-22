import { describe, expect, it } from 'vitest';
import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { movedRibbonX, shownRibbonPct } from './ribbonPlacement';

const pct = (units: number) => (units / PAGE_W) * 100;

describe('the ribbon position', () => {
  const left = { min: -pct(PAGE_W - RIBBON.edgePx), max: -pct(RIBBON.w + RIBBON.foldPx) };
  const right = { min: pct(RIBBON.foldPx), max: pct(PAGE_W - RIBBON.edgePx - RIBBON.w) };

  it('rests beside the spine on the page that is today', () => {
    expect(shownRibbonPct(undefined, 'right')).toBeCloseTo(pct(RIBBON.restPx), 2);
    expect(shownRibbonPct(undefined, 'left')).toBeCloseTo(-pct(RIBBON.restPx + RIBBON.w), 2);
  });

  it('keeps its spot on the page when today changes sides', () => {
    expect(shownRibbonPct(-30, 'right')).toBe(70);
    expect(shownRibbonPct(-30, 'left')).toBe(-30);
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
});
