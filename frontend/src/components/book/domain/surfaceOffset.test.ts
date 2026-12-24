import { describe, expect, it } from 'vitest';
import { surfaceOffset } from './surfaceOffset';

describe('surfaceOffset', () => {
  it('hangs 6 px below the header button when reading', () => {
    expect(surfaceOffset({ design: false, triggerBottom: 44, pageTop: 140 })).toBe(6);
  });

  it('starts 10 px below the page top in design mode, clear of the page flags', () => {
    expect(surfaceOffset({ design: true, triggerBottom: 44, pageTop: 140 })).toBe(106);
  });

  it('keeps the normal gap when no page is on screen or the page starts above the button', () => {
    expect(surfaceOffset({ design: true, triggerBottom: 44, pageTop: null })).toBe(6);
    expect(surfaceOffset({ design: true, triggerBottom: 144, pageTop: 100 })).toBe(6);
  });
});
