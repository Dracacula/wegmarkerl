import { describe, expect, it } from 'vitest';
import { LANDSCAPE_PHONE, LANDSCAPE_PHONE_MEDIA_QUERY, RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { bookLayout, footSpace } from './bookLayout';
import { computeBookScale } from './stageScale';

describe('bookLayout', () => {
  it('portrait phone: one page, bottom tray', () => {
    expect(bookLayout({ wide: false, landscapePhone: false })).toEqual({ mode: 'single', trayDock: 'bottom' });
  });

  it('landscape phone: a spread and a side tray, although the screen is under the desktop width', () => {
    expect(bookLayout({ wide: false, landscapePhone: true })).toEqual({ mode: 'spread', trayDock: 'side' });
  });

  it('tablet and desktop: a spread and the bottom tray', () => {
    expect(bookLayout({ wide: true, landscapePhone: false })).toEqual({ mode: 'spread', trayDock: 'bottom' });
  });

  it('a desktop window squeezed to a very short height counts as a landscape phone', () => {
    expect(bookLayout({ wide: true, landscapePhone: true })).toEqual({ mode: 'spread', trayDock: 'side' });
  });
});

describe('landscape phone', () => {
  it('is a landscape screen of at most 500 px height', () => {
    expect(LANDSCAPE_PHONE_MEDIA_QUERY).toBe('(orientation: landscape) and (max-height: 500px)');
  });

  it('shows the spread at 60 % of an 844 × 390 screen under the 44 px top bar', () => {
    const viewport = { w: 844, h: 390 - LANDSCAPE_PHONE.headerH };
    const scale = computeBookScale(viewport, 'spread', { ...LANDSCAPE_PHONE.chrome.read, frameH: 8 });
    expect((2 * PAGE_W + 8) * scale).toBeGreaterThanOrEqual(0.6 * 844);
    expect((PAGE_H + 8) * scale).toBeLessThanOrEqual(viewport.h);
  });

  it('keeps the tails on the screen when the book has markers, and gives up no room without them', () => {
    const viewport = { w: 844, h: 390 - LANDSCAPE_PHONE.headerH };
    const foot = footSpace({ mode: 'spread', landscapePhone: true, markers: 1 });
    const { read } = LANDSCAPE_PHONE.chrome;
    const scale = computeBookScale(viewport, 'spread', { ...read, bottom: read.bottom + foot, frameH: 8 });
    expect((PAGE_H + 8) * scale + RIBBON.drop * scale).toBeLessThanOrEqual(viewport.h);
    expect((2 * PAGE_W + 8) * scale).toBeGreaterThanOrEqual(0.55 * 844);
    expect(footSpace({ mode: 'spread', landscapePhone: true, markers: 0 })).toBe(0);
    expect(footSpace({ mode: 'spread', landscapePhone: false, markers: 1 })).toBe(0);
  });

  it('keeps the spread inside the width left by the side tray', () => {
    const viewport = { w: 844 - LANDSCAPE_PHONE.trayW, h: 390 - LANDSCAPE_PHONE.headerH };
    const scale = computeBookScale(viewport, 'spread', { ...LANDSCAPE_PHONE.chrome.design, frameH: 8 });
    expect((2 * PAGE_W + 8) * scale).toBeLessThanOrEqual(viewport.w - 2 * LANDSCAPE_PHONE.chrome.design.side);
  });

  it('shrinks the book with the height on very short screens instead of overflowing', () => {
    const viewport = { w: 667, h: 320 - LANDSCAPE_PHONE.headerH };
    const scale = computeBookScale(viewport, 'spread', { ...LANDSCAPE_PHONE.chrome.read, frameH: 8 });
    expect((PAGE_H + 8) * scale).toBeLessThanOrEqual(viewport.h);
  });
});
