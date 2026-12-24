/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { contrastRatio } from '@/theme/contrast.testutil';
import type { PhotoFrame as FrameId } from '../../domain/chapterDocument';
import { PhotoFrame } from './PhotoFrame';

const css = readFileSync(resolve(process.cwd(), 'src/theme/tokens.css'), 'utf8');
const dark = css.indexOf("[data-theme='dark']");
const THEMES = { light: css.slice(0, dark), dark: css.slice(dark) };
const hex = (theme: keyof typeof THEMES, token: string) => new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6});`).exec(THEMES[theme])![1];

const CASES = (['light', 'dark'] as const).flatMap((theme) =>
  ([['polaroid', '--book-print'], ['deckle', '--book-print'], ['clean', '--book-paper'], ['taped', '--book-paper']] as const).map(([frame, surface]) => [frame, theme, surface] as const)
);

it.each(CASES)('the caption of a %s photo is readable in the %s theme', (frame: FrameId, theme, surface) => {
  render(<PhotoFrame frame={frame} caption={<p>Pier</p>}>photo</PhotoFrame>);
  const ink = /var\((--[\w-]+)\)/.exec(screen.getByText('Pier').parentElement!.style.color)![1];
  expect(contrastRatio(hex(theme, ink), hex(theme, surface))).toBeGreaterThanOrEqual(4.5);
});
