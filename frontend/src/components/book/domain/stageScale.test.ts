import { describe, expect, it } from 'vitest';
import { PAGE_H, PAGE_RATIO, PAGE_W } from '../config/stage';
import { bookWidth, computeBookScale } from './stageScale';

const DESKTOP = { top: 56, bottom: 96, side: 72 };
const PHONE = { top: 56, bottom: 120, side: 8 };

describe('computeBookScale', () => {
  it('fits the case around the pages, not just the pages, into the height left by the chrome', () => {
    const frame = 24;
    const scale = computeBookScale({ w: 1280, h: 744 }, 'spread', { top: 30, bottom: 36, side: 64, frameH: frame });
    expect((PAGE_H + frame) * scale).toBeCloseTo(744 - 30 - 36, 6);
  });

  it('ignores the case when none is given', () => {
    expect(computeBookScale({ w: 1280, h: 800 }, 'spread', DESKTOP)).toBeCloseTo((800 - 56 - 96) / PAGE_H, 6);
  });

  it('keeps the 0.741 ratio at 1280×800 and 390×844', () => {
    const desktop = computeBookScale({ w: 1280, h: 800 }, 'spread', DESKTOP);
    const phone = computeBookScale({ w: 390, h: 844 }, 'single', PHONE);

    for (const scale of [desktop, phone]) {
      expect((PAGE_W * scale) / (PAGE_H * scale)).toBeCloseTo(0.741, 3);
    }
    expect(PAGE_RATIO).toBeCloseTo(0.741, 3);
  });

  it('fits the book inside the area left by the chrome', () => {
    const cases: [number, number, 'spread' | 'single', typeof DESKTOP][] = [
      [1280, 800, 'spread', DESKTOP],
      [390, 844, 'single', PHONE],
      [1920, 1080, 'spread', DESKTOP],
    ];
    for (const [w, h, mode, chrome] of cases) {
      const scale = computeBookScale({ w, h }, mode, chrome);
      expect(bookWidth(mode) * scale).toBeLessThanOrEqual(w - 2 * chrome.side + 1e-6);
      expect(PAGE_H * scale).toBeLessThanOrEqual(h - chrome.top - chrome.bottom + 1e-6);
    }
  });

  it('is bound by height on a wide desktop and by width on a phone', () => {
    expect(computeBookScale({ w: 1280, h: 800 }, 'spread', DESKTOP)).toBeCloseTo(
      (800 - 56 - 96) / PAGE_H,
      6
    );
    expect(computeBookScale({ w: 390, h: 844 }, 'single', PHONE)).toBeCloseTo(
      (390 - 16) / PAGE_W,
      6
    );
  });

  it('makes a spread twice as wide as a single page', () => {
    expect(bookWidth('spread')).toBeGreaterThanOrEqual(2 * PAGE_W);
    expect(bookWidth('single')).toBe(PAGE_W);
  });

  it('stays within sane bounds for tiny and huge viewports', () => {
    const tiny = computeBookScale({ w: 40, h: 40 }, 'spread', DESKTOP);
    const huge = computeBookScale({ w: 8000, h: 8000 }, 'spread', DESKTOP);
    expect(tiny).toBeGreaterThan(0);
    expect(huge).toBeLessThanOrEqual(1.25);
  });
});
