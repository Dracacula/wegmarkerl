/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TAB_COLOURS } from '../components/book/domain/catalog';

const css = readFileSync(resolve(process.cwd(), 'src/theme/tokens.css'), 'utf8');
const split = css.indexOf("[data-theme='dark']");
const blocks = { light: css.slice(0, split), dark: css.slice(split) } as const;

const hex = (theme: keyof typeof blocks, token: string): number[] => {
  const value = new RegExp(`--${token}:\\s*#([0-9A-Fa-f]{6});`).exec(blocks[theme])?.[1];
  if (!value) throw new Error(`${theme} --${token} is not a hex colour`);
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
};
const luminance = (rgb: number[]): number => {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('chapter tab colour tokens', () => {
  const themes = ['light', 'dark'] as const;

  it.each(TAB_COLOURS.flatMap((id) => themes.map((theme) => [id, theme] as const)))('%s has a tab and lettering colour in the %s theme', (id, theme) => {
    expect(() => hex(theme, `book-tab-${id}`)).not.toThrow();
    expect(() => hex(theme, `book-tab-${id}-ink`)).not.toThrow();
  });

  it.each(TAB_COLOURS.flatMap((id) => themes.map((theme) => [id, theme] as const)))('%s lettering reads on its tab in the %s theme', (id, theme) => {
    expect(contrast(hex(theme, `book-tab-${id}`), hex(theme, `book-tab-${id}-ink`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(TAB_COLOURS)('%s stands out from the dark desk', (id) => {
    expect(contrast(hex('dark', `book-tab-${id}`), hex('dark', 'book-deck'))).toBeGreaterThanOrEqual(3);
  });

  it('the dark tabs are not the same values as the light ones for the deep colours', () => {
    for (const id of ['navy', 'charcoal', 'oxblood', 'forest']) expect(hex('dark', `book-tab-${id}`)).not.toEqual(hex('light', `book-tab-${id}`));
  });
});
