import { describe, expect, it } from 'vitest';
import { DIVIDERS, TAB_COLOURS } from '../domain/catalog';
import { CHAPTER_COLOUR_TOKENS, CHAPTER_INK_TOKENS } from './contentsDesigns';
import { DIVIDER_STYLES, dividerStyleOf, PHONE_FLAGS } from './chapterTabs';
import { TABS } from './shell';

describe('chapter tab config', () => {
  it('every catalog divider and tab colour has a style and a token pair', () => {
    for (const id of DIVIDERS) expect(DIVIDER_STYLES[id as keyof typeof DIVIDER_STYLES]).toBeDefined();
    for (const id of TAB_COLOURS) {
      expect(CHAPTER_COLOUR_TOKENS[id]).toBe(`var(--book-tab-${id})`);
      expect(CHAPTER_INK_TOKENS[id]).toBe(`var(--book-tab-${id}-ink)`);
    }
  });

  it('the three dividers differ in shape: round, cut corners, swallowtail', () => {
    expect(DIVIDER_STYLES.index.clip).toBeUndefined();
    expect(DIVIDER_STYLES.index.radius).toBe('0 7px 7px 0');
    expect(DIVIDER_STYLES.folder.clip).toContain('polygon');
    expect(DIVIDER_STYLES.flag.clip).toContain('polygon');
    expect(DIVIDER_STYLES.folder.clip).not.toBe(DIVIDER_STYLES.flag.clip);
    expect(DIVIDER_STYLES.flag.radius).toBe('0');
    expect(new Set(Object.values(DIVIDER_STYLES).map((s) => s.band)).size).toBe(3);
  });

  it('an unknown divider id draws as the index tab', () => {
    expect(dividerStyleOf('zigzag')).toBe(DIVIDER_STYLES.index);
    expect(dividerStyleOf(undefined)).toBe(DIVIDER_STYLES.index);
    expect(dividerStyleOf('flag')).toBe(DIVIDER_STYLES.flag);
  });

  it('labels wrap to at most three lines and the tab is tall enough for one line of text', () => {
    expect(TABS.labelLines).toBe(3);
    expect(TABS.maxHeight).toBeGreaterThanOrEqual(TABS.minHeight);
    expect(TABS.minHeight).toBeGreaterThanOrEqual(74);
  });

  it('the phone flags are 10 px wide and the tap target is at least 44 px', () => {
    expect(PHONE_FLAGS.width).toBe(10);
    expect(PHONE_FLAGS.hit).toBeGreaterThanOrEqual(44);
  });
});
