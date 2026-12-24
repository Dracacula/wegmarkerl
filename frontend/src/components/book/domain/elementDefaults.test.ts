import { describe, expect, it } from 'vitest';
import { createDefaultElement, findOpenSlotOnPage } from './elementDefaults';
import { note, page, photo } from './fixtures.testutil';

const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe('findOpenSlotOnPage', () => {
  it('gives the preferred spot on an empty page', () => {
    expect(findOpenSlotOnPage(page('p', []), 40, 20, { preferredX: 8, preferredY: 66 })).toEqual({ x: 8, y: 66 });
  });
  it('moves to a non-overlapping spot when the preferred one is taken', () => {
    const map = photo('m', { x: 8, y: 10, w: 84, h: 52 });
    const spot = findOpenSlotOnPage(page('p', [map]), 40, 20, { preferredX: 8, preferredY: 30 });
    expect(overlap({ ...spot, w: 40, h: 20 }, map)).toBe(false);
  });
  it('finds free paper beside several elements', () => {
    const els = [photo('a', { x: 8, y: 8, w: 84, h: 40 }), note('b', { x: 8, y: 50, w: 40, h: 20 })];
    const spot = findOpenSlotOnPage(page('p', els), 40, 20);
    for (const el of els) expect(overlap({ ...spot, w: 40, h: 20 }, el)).toBe(false);
  });
  it('cascades a full page, so repeated adds never stack exactly and stay in bounds', () => {
    const wall = photo('wall', { x: 0, y: 0, w: 100, h: 100 });
    let elements = [wall];
    const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      const spot = findOpenSlotOnPage(page('p', elements), 40, 20);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.y).toBeGreaterThanOrEqual(0);
      expect(spot.x + 40).toBeLessThanOrEqual(100);
      expect(spot.y + 20).toBeLessThanOrEqual(100);
      const key = `${spot.x},${spot.y}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      elements = [...elements, note(`n${i}`, { ...spot, w: 40, h: 20 })];
    }
  });
});

describe('createDefaultElement placement', () => {
  it('puts a note below an existing map, not on it', () => {
    const map = photo('m', { type: 'map', x: 8, y: 10, w: 84, h: 52 } as never);
    const created = createDefaultElement('note', page('p', [map]));
    expect(overlap(created, map)).toBe(false);
  });
});

describe('a new stamp', () => {
  it('is a visa box in its own size', () => {
    const created = createDefaultElement('stamp', page('p', []));
    expect(created.stampStyle).toBe('visa');
    expect(created.w).toBeGreaterThan(created.h);
  });

  it('keeps a design the caller chose', () => {
    expect(createDefaultElement('stamp', page('p', []), { stampStyle: 'round' }).stampStyle).toBe('round');
  });
});
