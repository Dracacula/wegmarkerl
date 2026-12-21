import { describe, expect, it } from 'vitest';
import { PAGE_TYPE, pageType, pageTypeJu } from './pageType';
import { STAGE_UNIT_PX } from './stage';

const DESKTOP_SCALE = 560 / 492;

describe('pageType', () => {
  it('never renders below ~11 px on the 1440 x 900 spread', () => {
    for (const authored of [1.3, 1.45, 1.55, 1.65, 1.9, 2.25]) {
      expect(pageTypeJu(authored) * STAGE_UNIT_PX * DESKTOP_SCALE, String(authored)).toBeGreaterThanOrEqual(11);
    }
  });

  it('keeps the order of the authored sizes', () => {
    const sizes = [1.3, 1.45, 1.5, 1.6, 1.7, 1.85, 2.1, 2.25, 2.39].map(pageTypeJu);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('leaves sizes at or above the knee alone', () => {
    expect(pageTypeJu(PAGE_TYPE.kneeJu)).toBe(PAGE_TYPE.kneeJu);
    expect(pageTypeJu(4.2)).toBe(4.2);
  });

  it('formats a stage font size', () => {
    expect(pageType(1.3)).toBe('calc(2 * var(--ju))');
  });
});
