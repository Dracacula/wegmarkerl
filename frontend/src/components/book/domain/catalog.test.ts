import { describe, expect, it } from 'vitest';
import autopilotFixtures from '@shared/journal/autopilot.fixtures.json';
import assignmentFixtures from '@shared/journal/layout-assignment.fixtures.json';
import {
  applyLayout,
  assignElementsToSlots,
  chooseAutopilotLayout,
  COVER_OPTIONS,
  findLayout,
  firstFreeSlot,
  LAYOUTS,
  suggestLayouts,
} from './catalog';
import type { JournalElement, JournalPageDocV2 } from './chapterDocument';

describe('catalog', () => {
  it('exposes layouts and the five linens', () => {
    expect(findLayout('photo-note.v1')?.slots).toHaveLength(2);
    expect(findLayout('nope')).toBeUndefined();
    expect(LAYOUTS.some((l) => l.internal)).toBe(true);
    expect(COVER_OPTIONS.linens).toHaveLength(5);
  });
});

describe('assignElementsToSlots', () => {
  it.each(assignmentFixtures)('matches shared fixtures: $name', (fixture) => {
    const layout = findLayout(fixture.layoutId)!;
    expect(layout).toBeDefined();
    expect(assignElementsToSlots(layout, fixture.elements as JournalElement[])).toEqual(
      fixture.expected
    );
  });
});

describe('autopilot layout choice', () => {
  it.each(autopilotFixtures)('matches shared fixtures: $name', (fixture) => {
    expect(chooseAutopilotLayout(fixture.photoCount, fixture.hasStops, fixture.hasTicket)).toBe(
      fixture.expected
    );
  });

  it('suggests the autopilot pick first, then up to two further distinct layouts', () => {
    expect(suggestLayouts(4, true)).toEqual(['photo-grid.v1', 'two-photos.v1', 'day-mix.v1']);
    expect(suggestLayouts(0, true)).toEqual(['map-stops.v1', 'diary.v1']);
    expect(suggestLayouts(0, false)).toEqual(['diary.v1']);
    expect(suggestLayouts(0, false, true)).toEqual(['ticket-note.v1', 'diary.v1']);
    for (const photos of [0, 1, 2, 5]) {
      const picks = suggestLayouts(photos, false);
      expect(new Set(picks).size).toBe(picks.length);
      expect(picks[0]).toBe(chooseAutopilotLayout(photos, false));
    }
  });
});

describe('applyLayout', () => {
  const el = (id: string, type: string, x: number, y: number, extra = {}) =>
    ({ id, type, x, y, w: 20, h: 10, rotation: 7, zIndex: 1, ...extra }) as unknown as JournalElement;

  const page: JournalPageDocV2 = {
    id: 'p',
    kind: 'day',
    arrangedBy: 'auto',
    layoutId: 'old.v1',
    elements: [
      el('photo-a', 'photo', 10, 10),
      el('note', 'note', 10, 50),
      el('photo-b', 'photo', 10, 80, { slotId: 'stale' }),
      el('sticker', 'sticker', 33, 44, { slotId: 'gone' }),
    ],
  };

  it('keeps leftovers and deletes nothing', () => {
    const layout = findLayout('photo-note.v1')!;
    const next = applyLayout(page, 'photo-note.v1');

    expect(next.elements.map((e) => e.id)).toEqual(page.elements.map((e) => e.id));
    expect(next.layoutId).toBe('photo-note.v1');
    expect(next.arrangedBy).toBe('user');

    const [p1, n1] = layout.slots;
    const photoA = next.elements.find((e) => e.id === 'photo-a')!;
    const note = next.elements.find((e) => e.id === 'note')!;
    expect(photoA).toMatchObject({ slotId: 'p1', x: p1.x, y: p1.y, w: p1.w, h: p1.h, rotation: 0 });
    expect(note).toMatchObject({ slotId: 'n1', x: n1.x, y: n1.y, w: n1.w, h: n1.h });

    const photoB = next.elements.find((e) => e.id === 'photo-b')!;
    const sticker = next.elements.find((e) => e.id === 'sticker')!;
    expect(photoB).toMatchObject({ x: 10, y: 80, w: 20, h: 10, rotation: 7 });
    expect(sticker).toMatchObject({ x: 33, y: 44, w: 20, h: 10, rotation: 7 });
    expect('slotId' in photoB).toBe(false);
    expect('slotId' in sticker).toBe(false);
  });

  it('does not mutate the input page', () => {
    const before = JSON.stringify(page);
    applyLayout(page, 'photo-note.v1');
    expect(JSON.stringify(page)).toBe(before);
  });

  it('frees every element on the blank layout', () => {
    const next = applyLayout(page, 'blank.v1');
    expect(next.elements).toHaveLength(4);
    expect(next.elements.some((e) => e.slotId)).toBe(false);
    expect(next.layoutId).toBe('blank.v1');
  });

  it('returns the page unchanged for an unknown layout', () => {
    expect(applyLayout(page, 'missing.v9')).toBe(page);
  });
});

describe('firstFreeSlot', () => {
  const page = (elements: Partial<JournalElement>[], layoutId: string | null = 'photo-note.v1') =>
    ({ id: 'p', kind: 'day', layoutId, arrangedBy: 'auto', elements }) as unknown as JournalPageDocV2;

  it('returns the first slot of the layout that accepts the kind', () => {
    expect(firstFreeSlot(page([]), 'photo')?.id).toBe('p1');
    expect(firstFreeSlot(page([]), 'note')?.id).toBe('n1');
  });

  it('skips slots already held by an element via slotId', () => {
    expect(firstFreeSlot(page([{ id: 'a', type: 'note', slotId: 'n1' }]), 'note')).toBeUndefined();
    expect(firstFreeSlot(page([{ id: 'a', type: 'photo', slotId: 'p1' }]), 'note')?.id).toBe('n1');
  });

  it('is undefined without a known layout or a matching slot kind', () => {
    expect(firstFreeSlot(page([], null), 'photo')).toBeUndefined();
    expect(firstFreeSlot(page([], 'nope'), 'photo')).toBeUndefined();
    expect(firstFreeSlot(page([]), 'sticker')).toBeUndefined();
  });
});
