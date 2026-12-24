import { describe, expect, it } from 'vitest';
import { STAMP_DESIGNS, STAMP_DESIGN_IDS, resolveStampDesign } from './stampDesigns';
import { STAMP_SILHOUETTES } from './stampSilhouettes';

describe('stamp designs', () => {
  it('the visa box is the first design and the default', () => {
    expect(STAMP_DESIGN_IDS[0]).toBe('visa');
    expect(resolveStampDesign(undefined).id).toBe('visa');
    expect(resolveStampDesign('unknown').id).toBe('visa');
  });

  it('keeps the stored designs valid', () => {
    for (const id of ['round', 'rectangle', 'oval', 'diamond', 'wax-seal']) expect(resolveStampDesign(id).id).toBe(id);
  });

  it('every design has exactly one silhouette', () => {
    for (const design of STAMP_DESIGNS) {
      const s = STAMP_SILHOUETTES[design.id];
      expect(s, design.id).toBeDefined();
      expect(s.viewBox.w).toBeGreaterThan(0);
      expect(s.viewBox.h).toBeGreaterThan(0);
    }
    expect(Object.keys(STAMP_SILHOUETTES).sort()).toEqual([...STAMP_DESIGN_IDS].sort());
    {
    }
  });
});
