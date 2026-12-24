/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.testutil';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const css = read('src/theme/book-foils.css');
const tokens = read('src/theme/tokens.css');

const declarations = (block: string) => Object.fromEntries([...block.matchAll(/(--[\w-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const rule = (selector: string) => declarations(css.split('}').find((part) => part.replace(/\/\*[\s\S]*?\*\//g, '').split('{')[0].trim() === selector)?.split('{')[1] ?? '');
const [lightTokens, darkTokens] = [tokens.slice(0, tokens.indexOf("[data-theme='dark']")), tokens.slice(tokens.indexOf("[data-theme='dark']"))].map(declarations);

const silver = rule("[data-book-foil='silver']");
const silverDark = { ...silver, ...rule("[data-theme='dark'][data-book-foil='silver']") };
const blind = rule("[data-book-foil='blind']");
const ACCENT = ['--book-brass', '--book-brass-ink', '--book-brass-soft', '--book-thread', '--book-foil-hi', '--book-foil-mid', '--book-foil-lo', '--book-foil-flat', '--book-foil-frame', '--book-foil-text', '--book-on-brass', '--book-ribbon', '--book-pin'];
const GOLD = Object.fromEntries(ACCENT.map((name) => [name, [lightTokens[name], darkTokens[name]]]));

describe('the metal inside the book follows the cover foil', () => {
  it.each([['silver', silver], ['silver in the dark', silverDark], ['blind', blind]] as const)('%s sets every accent, and none stays gold', (_name, set) => {
    for (const name of ACCENT) {
      expect(set[name], name).toBeDefined();
      expect(GOLD[name], name).not.toContain(set[name]);
    }
  });

  it('is loaded after the tokens it replaces', () => {
    const index = read('src/index.css');
    expect(index.indexOf('book-foils.css')).toBeGreaterThan(index.indexOf('tokens.css'));
  });

  it('silver text and lines stand out from the paper as much as they have to', () => {
    for (const [set, paper] of [[silver, lightTokens['--book-paper']], [silverDark, darkTokens['--book-paper']]] as const) {
      expect(contrastRatio(set['--book-brass-ink'], paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(set['--book-brass'], paper)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(set['--book-thread'], paper)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(set['--book-on-brass'], set['--book-brass'])).toBeGreaterThanOrEqual(4.5);
    }
  });
});
