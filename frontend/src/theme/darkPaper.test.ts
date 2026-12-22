/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.testutil';

const css = readFileSync(resolve(process.cwd(), 'src/theme/tokens.css'), 'utf8');
const darkBlock = css.slice(css.indexOf("[data-theme='dark']"));
const hex = (token: string): number[] => {
  const value = new RegExp(`--${token}:\\s*#([0-9A-Fa-f]{6});`).exec(darkBlock)?.[1];
  if (!value) throw new Error(`dark --${token} is not a hex colour`);
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
};

describe('dark book paper', () => {
  it.each(['book-paper', 'book-paper-warm', 'book-paper-edge', 'book-pop', 'book-tray'])('%s is warm like the light paper, not blue-grey', (token) => {
    const [r, , b] = hex(token);
    expect(r).toBeGreaterThan(b);
  });

  it.each([
    ['book-ink', 7],
    ['book-ink-2', 7],
    ['book-ink-3', 4.5],
    ['book-pencil', 3],
  ] as const)('%s keeps its contrast on both papers', (ink, min) => {
    expect(contrastRatio(hex(ink), hex('book-paper'))).toBeGreaterThanOrEqual(min);
    expect(contrastRatio(hex(ink), hex('book-paper-warm'))).toBeGreaterThanOrEqual(min);
  });
});
