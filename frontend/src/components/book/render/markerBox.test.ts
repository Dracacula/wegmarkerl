import { describe, expect, it } from 'vitest';
import { MARKER_FOLD_BLEED } from '../config/motion';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { LeafSide } from '../domain/markerAdd';
import { edgesShownPast, markerExtent, type ShownMarker } from '../domain/markerLooks';
import { aroundClip } from './markerBox';

const note = (x: number, y: number, extra: Partial<ShownMarker> = {}): ShownMarker => ({ id: 'n', kind: 'sticky', anchor: {}, x, y, w: 24, rotation: 0, ...extra });
const clipOf = (marker: ShownMarker, side: LeafSide = 'right', underCover = false) => aroundClip(side, underCover, edgesShownPast(marker, side));

/** What an `inset()` on a page-sized box lets through. */
const shown = (clip: string, x: number, y: number) => {
  const [top, right, bottom, left] = clip.match(/^inset\((.*)\)$/)![1].split(' ').map(parseFloat);
  return x > left && x < PAGE_W - right && y > top && y < PAGE_H - bottom;
};

describe('the cut of a covered marker', () => {
  it.each<[string, ShownMarker, LeafSide]>([
    ['right', note(86, 40), 'right'],
    ['left', note(-10, 40), 'left'],
    ['top', note(40, -6), 'right'],
    ['bottom', note(40, 90), 'left'],
    ['right, turned', note(86, 40, { rotation: 12 }), 'right'],
    ['top, a chapter tab', { id: 't', kind: 'tab', anchor: {}, edge: 'top', offset: 40 }, 'right'],
  ])('past one edge (%s) is a plain rectangle that shows exactly what lies off the page', (_, marker, side) => {
    const clip = clipOf(marker, side);
    expect(clip).toMatch(/^inset\(/);
    const { x, y, w, h } = markerExtent(marker);
    for (let i = 0; i <= 20; i++)
      for (let k = 0; k <= 20; k++) {
        const [px, py] = [x + (w * i) / 20, y + (h * k) / 20];
        expect(shown(clip, px, py), `${px},${py}`).toBe(px < 0 || px > PAGE_W || py < 0 || py > PAGE_H);
      }
  });

  it('never lets a marker show past the spine', () => {
    expect(shown(clipOf(note(-5, -6), 'right'), -4, -4)).toBe(false);
    expect(shown(clipOf(note(85, -6), 'left'), PAGE_W + 4, -4)).toBe(false);
  });

  it('past two edges follows the page corner, and reaches no further than a marker can', () => {
    for (const clip of [clipOf(note(86, 90)), clipOf(note(-10, -6), 'left'), clipOf(note(86, 40), 'right', true)]) {
      expect(clip).toMatch(/^path\(/);
      const numbers = clip.match(/-?\d+(\.\d+)?/g)!.map(Number);
      expect(Math.min(...numbers)).toBeGreaterThanOrEqual(-MARKER_FOLD_BLEED);
      expect(Math.max(...numbers)).toBeLessThanOrEqual(PAGE_H + MARKER_FOLD_BLEED);
    }
  });

  it('keeps the shadow of a note that ends just inside the next edge', () => {
    const h = (24 / 100) * PAGE_W;
    expect(clipOf(note(86, ((PAGE_H - h - 3) / PAGE_H) * 100))).toMatch(/^path\(/);
  });

  it('hides a marker that stays inside its page', () => {
    const clip = clipOf(note(30, 40));
    expect(shown(clip, PAGE_W / 2, PAGE_H / 2)).toBe(false);
  });
});
