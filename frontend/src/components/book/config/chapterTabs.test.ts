import { describe, expect, it } from 'vitest';
import { DIVIDERS, TAB_COLOURS } from '../domain/catalog';
import { CHAPTER_COLOUR_TOKENS, CHAPTER_INK_TOKENS } from './contentsDesigns';
import { DIVIDER_STYLES, dividerStyleOf, PHONE_FLAGS } from './chapterTabs';

describe('chapter tab config', () => {
  it('every catalog divider and tab colour has a style and a token pair', () => {
    for (const id of DIVIDERS) expect(DIVIDER_STYLES[id as keyof typeof DIVIDER_STYLES]).toBeDefined();
    for (const id of TAB_COLOURS) {
      expect(CHAPTER_COLOUR_TOKENS[id]).toBe(`var(--book-tab-${id})`);
      expect(CHAPTER_INK_TOKENS[id]).toBe(`var(--book-tab-${id}-ink)`);
    }
  });

  it('an unknown divider id draws as the index tab', () => {
    expect(dividerStyleOf('zigzag')).toBe(DIVIDER_STYLES.index);
    expect(dividerStyleOf(undefined)).toBe(DIVIDER_STYLES.index);
    expect(dividerStyleOf('flag')).toBe(DIVIDER_STYLES.flag);
  });

  it('the phone flag tap target is at least 44 px', () => {
    expect(PHONE_FLAGS.hit).toBeGreaterThanOrEqual(44);
  });
});
