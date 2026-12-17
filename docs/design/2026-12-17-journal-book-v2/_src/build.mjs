// node _src/build.mjs  -> rewrites direction-a.html and direction-b.html next to index.html
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = join(dirname(fileURLToPath(import.meta.url)), '..');
const { buildA } = await import('./dir-a.mjs');
writeFileSync(join(out, 'direction-a.html'), buildA());
if (existsSync(join(out, '_src', 'dir-b.mjs'))) {
  const { buildB } = await import('./dir-b.mjs');
  writeFileSync(join(out, 'direction-b.html'), buildB());
}
const { DEFS, LINEN, GRAIN, ic } = await import('./shared.mjs');
const ICONS = Object.fromEntries(['grid', 'map', 'photo', 'sticker', 'note', 'stamp', 'stops', 'stats', 'weather', 'pin', 'gallery', 'strip', 'quote', 'checklist', 'ticket', 'divider', 'layers', 'copy', 'trash', 'more', 'plus', 'undo', 'redo', 'left', 'right', 'warn', 'check'].map((n) => [n, ic(n, n === 'more' || n === 'plus' ? 16 : 20)]));
writeFileSync(join(out, 'prototype.html'), readFileSync(join(out, '_src', 'prototype.src.html'), 'utf8').replace('<!--DEFS-->', DEFS).replace('/*WEAVE*/', LINEN).replace('/*GRAIN*/', GRAIN(0.05)).replace('/*ICONS*/{}', JSON.stringify(ICONS)));
console.log('built');
