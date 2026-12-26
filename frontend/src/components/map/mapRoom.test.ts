import { describe, expect, it } from 'vitest';
import { fitPadding, visibleOffset } from './mapRoom';

const phone = { width: 390, height: 844 };
const covered = { top: 101, bottom: 152 };

describe('fitPadding', () => {
  it('keeps the same edge on all sides when nothing lies on the map', () => {
    expect(fitPadding(phone, undefined, true)).toEqual({ top: 64, bottom: 64, left: 64, right: 64 });
  });

  it('keeps pins out from under the bars, the search field, the buttons and the card', () => {
    const padding = fitPadding(phone, covered, true);
    const pinRadius = 14;
    const searchField = 12 + 44;
    const buttons = 12 + 44;
    expect(padding.top - pinRadius).toBeGreaterThan(covered.top + searchField);
    expect(padding.bottom - pinRadius).toBeGreaterThan(covered.bottom);
    expect(padding.right - pinRadius).toBeGreaterThan(buttons);
  });

  it('needs less room at the top without a search field', () => {
    expect(fitPadding(phone, covered, false).top).toBeLessThan(fitPadding(phone, covered, true).top);
  });

  it.each([
    ['a small phone with the card half open', { width: 320, height: 568 }, { top: 101, bottom: 56 + 214 }],
    ['a phone on its side', { width: 667, height: 375 }, covered],
    ['a tiny window', { width: 200, height: 260 }, covered],
  ])('leaves an open part of the map on %s', (_, size, area) => {
    const { top, bottom, left, right } = fitPadding(size, area, true);
    expect(top + bottom).toBeLessThan(size.height);
    expect(left + right).toBeLessThan(size.width);
    expect(top).toBeGreaterThanOrEqual(area.top);
    expect(bottom).toBeGreaterThanOrEqual(area.bottom);
  });
});

describe('visibleOffset', () => {
  it('is the way from the middle of the map to the middle of its open part', () => {
    expect(visibleOffset({ top: 100, bottom: 200 })).toEqual([0, -50]);
    expect(visibleOffset(undefined)).toEqual([0, 0]);
  });
});
