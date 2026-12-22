/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COVER_OPTIONS } from '../components/book/domain/catalog';

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

const indexHtml = read('index.html');
const tokensCss = read('src/theme/tokens.css');

const fontsourceImports = (): string[] =>
  [...read('src/main.tsx').matchAll(/import '(@fontsource(?:-variable)?\/[^']+)'/g)].map((m) => m[1]);

const cssPathOf = (spec: string): string => {
  const [scope, name, ...rest] = spec.split('/');
  return `node_modules/${scope}/${name}/${rest.length ? rest.join('/') : 'index.css'}`;
};

const loadedFamilies = (): Set<string> => {
  const families = new Set<string>();
  for (const spec of fontsourceImports()) {
    for (const m of read(cssPathOf(spec)).matchAll(/font-family:\s*'([^']+)'/g)) families.add(m[1]);
  }
  return families;
};

const firstFamily = (token: string): string => {
  const value = new RegExp(`--${token}:\\s*([^;]+);`).exec(tokensCss)?.[1] ?? '';
  return value.split(',')[0].trim().replace(/^'|'$/g, '');
};

describe('self-hosted fonts', () => {
  it('index.html has no fonts.googleapis.com or fonts.gstatic.com reference', () => {
    expect(indexHtml).not.toMatch(/fonts\.googleapis\.com/);
    expect(indexHtml).not.toMatch(/fonts\.gstatic\.com/);
  });

  it('every imported font stylesheet exists', () => {
    const specs = fontsourceImports();
    expect(specs.length).toBeGreaterThan(0);
    for (const spec of specs) expect(() => read(cssPathOf(spec))).not.toThrow();
  });

  it.each(['font-sans', 'font-serif', 'font-numeric', 'font-hand', 'font-label'])(
    '--%s names a family that an imported package declares',
    (token) => {
      expect(loadedFamilies().has(firstFamily(token))).toBe(true);
    }
  );
});

describe('fieldbook tokens', () => {
  it.each(COVER_OPTIONS.linens)('defines the %s linen swatch for light and dark (built as var(--book-linen-<name>))', (linen) => {
    const dark = tokensCss.slice(tokensCss.indexOf("[data-theme='dark']"));
    const light = tokensCss.slice(0, tokensCss.indexOf("[data-theme='dark']"));
    expect(light).toContain(`--book-linen-${linen}:`);
    expect(dark).toContain(`--book-linen-${linen}:`);
  });

  const css = tokensCss;
  const names = (block: string) => new Set([...block.matchAll(/(--book-[\w-]+):/g)].map((m) => m[1]));
  const light = names(css.slice(0, css.indexOf("[data-theme='dark']")));
  const dark = names(css.slice(css.indexOf("[data-theme='dark']")));

  it('defines book tokens for light and dark with the same names', () => {
    expect(light.size).toBeGreaterThan(20);
    expect([...dark].sort()).toEqual([...light].filter((n) => dark.has(n)).sort());
    for (const n of ['--book-brass', '--book-thread', '--book-chalk', '--book-pencil', '--book-ribbon', '--book-grain', '--book-desk']) {
      expect(light.has(n)).toBe(true);
      expect(dark.has(n)).toBe(true);
    }
  });

  it('takes the paper grain from a picture: a generated SVG noise is worked out again for every tile a phone draws', () => {
    const grains = [...css.matchAll(/--book-grain:([^;]+);/g)].map((m) => m[1]);
    expect(grains).toHaveLength(2);
    for (const grain of grains) expect(grain).toMatch(/^url\('\.\/textures\/book-grain-(light|dark)\.webp'\) 0 0\/140px 140px$/);
    expect(css).not.toContain('%3CfeTurbulence');
  });
});
