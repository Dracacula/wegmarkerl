import { describe, expect, it } from 'vitest';
import { HEADER_FOLD } from '../config/headerFold';
import { foldHeader, type FoldStep } from './headerFold';

const CLEARANCE = 16;
const GAP = 6;

const AVAILABLE = { 1280: 414, 1100: 324, 1024: 286 } as const;

interface Item {
  id: string;
  full: number;
  icon: number;
}

function layout(items: readonly Item[]) {
  const natural = items.reduce((sum, item) => sum + item.full, 0) + GAP * (items.length - 1);
  const steps: FoldStep[] = HEADER_FOLD.order.flatMap((id) => {
    const item = items.find((candidate) => candidate.id === id);
    return item ? [{ id, saves: item.full - item.icon }] : [];
  });
  return { natural, steps };
}

const fixed = (id: string, width: number): Item => ({ id, full: width, icon: width });
const EN = { status: { id: 'status', full: 61, icon: 22 }, quickRead: { id: 'quickAdd', full: 108, icon: 32 }, share: { id: 'share', full: 82, icon: 32 } };
const DE = { status: { id: 'status', full: 100, icon: 22 }, quickRead: { id: 'quickAdd', full: 166, icon: 32 }, share: { id: 'share', full: 70, icon: 32 } };
const designTools = [fixed('undo', 32), fixed('redo', 32), fixed('sep', 1)];
const quickIcon = fixed('quickAdd', 32);
const settings = fixed('settings', 32);
const done = { id: 'done', full: 81, icon: 32 };

const WIDTHS = [1280, 1100, 1024] as const;

interface Row {
  name: string;
  items: Item[];
  folded: [string[], string[], string[]];
}

const fold = (row: Row, index: number) => {
  const { natural, steps } = layout(row.items);
  return foldHeader({ available: AVAILABLE[WIDTHS[index]], natural, steps, clearance: CLEARANCE });
};

describe('foldHeader by window width', () => {
  const rows: Row[] = [
    { name: 'English, reading', items: [EN.status, EN.quickRead], folded: [[], [], []] },
    { name: 'German, reading', items: [DE.status, DE.quickRead], folded: [[], [], ['status']] },
    { name: 'English, designing', items: [EN.status, ...designTools, quickIcon, done], folded: [[], [], []] },
    { name: 'German, designing', items: [DE.status, ...designTools, quickIcon, done], folded: [[], [], ['status']] },
    { name: 'English, reading, with Share and Chapter settings', items: [EN.status, EN.quickRead, EN.share, settings], folded: [[], [], ['status']] },
    { name: 'German, reading, with Share and Chapter settings', items: [DE.status, DE.quickRead, DE.share, settings], folded: [[], ['status'], ['status', 'quickAdd']] },
    { name: 'English, designing, with Share and Chapter settings', items: [EN.status, ...designTools, quickIcon, EN.share, settings, done], folded: [[], ['status', 'share'], ['status', 'share', 'done']] },
    { name: 'German, designing, with Share and Chapter settings', items: [DE.status, ...designTools, quickIcon, DE.share, settings, done], folded: [['status'], ['status', 'share'], ['status', 'share', 'done']] },
  ];

  for (const row of rows) {
    it.each(WIDTHS.map((width, index) => [width, index] as const))(`${row.name} at %i px`, (_width, index) => {
      expect(fold(row, index)).toEqual(row.folded[index]);
    });
  }
});

describe('foldHeader boundaries', () => {
  const steps: FoldStep[] = [
    { id: 'status', saves: 40 },
    { id: 'quickAdd', saves: 70 },
    { id: 'share', saves: 50 },
  ];

  it('keeps everything when the group plus the clearance fits exactly', () => {
    expect(foldHeader({ available: 216, natural: 200, steps, clearance: 16 })).toEqual([]);
  });

  it('folds Saved first when one pixel is missing', () => {
    expect(foldHeader({ available: 215, natural: 200, steps, clearance: 16 })).toEqual(['status']);
  });

  it('folds in the approved order, one step at a time, and stops when it fits', () => {
    expect(foldHeader({ available: 160 + 16, natural: 200, steps, clearance: 16 })).toEqual(['status']);
    expect(foldHeader({ available: 90 + 16, natural: 200, steps, clearance: 16 })).toEqual(['status', 'quickAdd']);
    expect(foldHeader({ available: 40 + 16, natural: 200, steps, clearance: 16 })).toEqual(['status', 'quickAdd', 'share']);
  });

  it('folds everything it can when there is no room at all', () => {
    expect(foldHeader({ available: 0, natural: 200, steps, clearance: 16 })).toEqual(['status', 'quickAdd', 'share']);
  });

  it('keeps everything when it is wider than the group', () => {
    expect(foldHeader({ available: 5000, natural: 200, steps, clearance: 16 })).toEqual([]);
  });

  it('skips an item that is an icon already', () => {
    expect(foldHeader({ available: 0, natural: 200, steps: [{ id: 'status', saves: 40 }, { id: 'quickAdd', saves: 0 }], clearance: 16 })).toEqual(['status']);
  });
});

describe('the fold order', () => {
  it('folds Saved, Quick add and Share, then Done, and drops the hairline last', () => {
    expect(HEADER_FOLD.order).toEqual(['status', 'quickAdd', 'share', 'done', 'separator']);
  });

  it('folds Done only after Saved, Quick add and Share are icons', () => {
    const steps: FoldStep[] = HEADER_FOLD.order.map((id) => ({ id, saves: 40 }));
    expect(foldHeader({ available: 0, natural: 250, steps, clearance: 16 })).toEqual([...HEADER_FOLD.order]);
    expect(foldHeader({ available: 130 + 16, natural: 250, steps, clearance: 16 })).toEqual(HEADER_FOLD.order.slice(0, 3));
  });

  it('drops the undo/redo hairline only when everything before it is folded and one more pixel is missing', () => {
    const steps: FoldStep[] = [
      { id: 'status', saves: 39 },
      { id: 'quickAdd', saves: 76 },
      { id: 'share', saves: 50 },
      { id: 'done', saves: 49 },
      { id: 'separator', saves: 1 },
    ];
    const natural = 500;
    const allButHairline = natural - (39 + 76 + 50 + 49);
    expect(foldHeader({ available: allButHairline + CLEARANCE, natural, steps, clearance: CLEARANCE })).toEqual(['status', 'quickAdd', 'share', 'done']);
    expect(foldHeader({ available: allButHairline - 1 + CLEARANCE, natural, steps, clearance: CLEARANCE })).toEqual(['status', 'quickAdd', 'share', 'done', 'separator']);
  });
});
