import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = __dirname;
const CHROME_FILES = [
  'render/ChapterSurface.tsx',
  'render/PhoneMenu.tsx',
  'render/PageSheet.tsx',
  'render/sheetRows.ts',
  'render/QuickAdd.tsx',
  'render/ShareChapterPopover.tsx',
  'render/ShareChapterBody.tsx',
  'render/ChapterSettingsBody.tsx',
  'render/SyncBar.tsx',
  'edit/PageFlagMenu.tsx',
  'edit/FillModeCard.tsx',
  'edit/TrayFrame.tsx',
  'edit/Tray.tsx',
  'edit/CoverToolbox.tsx',
];

describe('book typefaces stay in the book', () => {
  it.each(CHROME_FILES)('%s uses the app fonts, no serif or hand face', (file) => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    expect(source).not.toMatch(/--font-(serif|hand)|font-serif|font-hand/);
  });

  it('every listed chrome file exists', () => {
    const all = new Set([...readdirSync(join(ROOT, 'render')).map((f) => `render/${f}`), ...readdirSync(join(ROOT, 'edit')).map((f) => `edit/${f}`)]);
    CHROME_FILES.forEach((file) => expect(all.has(file)).toBe(true));
  });
});
