import { describe, expect, it } from 'vitest';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { CHAPTER_LIMITS } from '../config/stage';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { planQuickAdd } from './quickAdd';

const TODAY = '2026-06-15';
const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function page(id: string, dayId: string | null, extra: Partial<JournalPageDocV2> = {}): JournalPageDocV2 {
  return { id, kind: dayId ? 'day' : 'opener', ...(dayId ? { dayId } : {}), arrangedBy: 'auto', elements: [], ...extra };
}

function fixture(
  dates: (string | null)[],
  opts: { canEdit?: boolean; pageExtra?: Partial<JournalPageDocV2> } = {}
) {
  const tripId = guid(1);
  const days: JournalDayDto[] = dates.map((date, i) => ({
    dayId: guid(100 + i),
    dayNumber: i + 1,
    kind: 'Day',
    date,
    title: `Day ${i + 1}`,
    isUpcoming: false,
  }));
  const doc: JournalDocumentV2 = {
    version: 2,
    fillMode: 'autopilot',
    generatedDayKeys: [],
    removedDayKeys: [],
    pages: [page('op', null), ...days.map((d, i) => page(`d${i}`, d.dayId, opts.pageExtra))],
  };
  const trip = { tripId, days, activeChapter: { canEdit: opts.canEdit ?? true } } as unknown as JournalTripDto;
  return { trips: [trip], docs: new Map([[tripId, doc]]) };
}

const note = { kind: 'note', text: 'hello' } as const;

describe('planQuickAdd target page', () => {
  it("uses the page of today's date", () => {
    const f = fixture(['2026-06-14', TODAY, '2026-06-16']);
    expect(planQuickAdd({ ...f, today: TODAY, payload: note })?.pageId).toBe('d1');
  });

  it("uses the last non-upcoming day when today has no page", () => {
    const f = fixture(['2026-06-10', '2026-06-12', '2026-06-20']);
    expect(planQuickAdd({ ...f, today: TODAY, payload: note })?.pageId).toBe('d1');
  });

  it('takes the date from the server today, not the browser clock', () => {
    const f = fixture(['2026-06-14', '2026-06-15']);
    expect(planQuickAdd({ ...f, today: '2026-06-14', payload: note })?.pageId).toBe('d0');
  });

  it('skips undated and upcoming days and returns null when none is left', () => {
    expect(planQuickAdd({ ...fixture([null, '2026-06-16']), today: TODAY, payload: note })).toBeNull();
  });

  it('skips read-only chapters and full pages', () => {
    expect(planQuickAdd({ ...fixture([TODAY], { canEdit: false }), today: TODAY, payload: note })).toBeNull();
    const full: JournalElement[] = Array.from({ length: CHAPTER_LIMITS.elementsPerPage }, (_, i) => ({
      id: `e${i}`, type: 'sticker', stickerId: 'sunburst', x: 0, y: 0, w: 5, h: 5, rotation: 0, zIndex: i,
    }) as JournalElement);
    expect(
      planQuickAdd({ ...fixture([TODAY], { pageExtra: { elements: full } }), today: TODAY, payload: note })
    ).toBeNull();
  });

  it('honours an explicit tripId', () => {
    const f = fixture([TODAY]);
    expect(planQuickAdd({ ...f, today: TODAY, tripId: guid(2), payload: note })).toBeNull();
    expect(planQuickAdd({ ...f, today: TODAY, tripId: guid(1), payload: note })?.tripId).toBe(guid(1));
  });
});

describe('planQuickAdd element', () => {
  it('builds a note and a photo on top of the page', () => {
    const f = fixture([TODAY]);
    const n = planQuickAdd({ ...f, today: TODAY, payload: note })!.element;
    expect(n).toMatchObject({ type: 'note', text: 'hello' });
    const p = planQuickAdd({
      ...f,
      today: TODAY,
      payload: { kind: 'photo', attachmentId: 'att-1' },
    })!.element;
    expect(p).toMatchObject({ type: 'photo', attachmentId: 'att-1' });
  });

  it('puts the element into the first free layout slot', () => {
    const f = fixture([TODAY], { pageExtra: { layoutId: 'photo-note.v1' } });
    const el = planQuickAdd({ ...f, today: TODAY, payload: { kind: 'photo', attachmentId: 'a' } })!.element;
    expect(el).toMatchObject({ slotId: 'p1', x: 10, y: 14, w: 80, h: 46, rotation: 0 });
  });

  it('falls back to an open spot when the slot is taken', () => {
    const taken = {
      id: 'x', type: 'photo', attachmentId: 'a', slotId: 'p1', x: 10, y: 14, w: 80, h: 46, rotation: 0, zIndex: 1,
    } as JournalElement;
    const f = fixture([TODAY], { pageExtra: { layoutId: 'photo-note.v1', elements: [taken] } });
    const el = planQuickAdd({ ...f, today: TODAY, payload: { kind: 'photo', attachmentId: 'b' } })!.element;
    expect(el.slotId).toBeUndefined();
    expect(el.zIndex).toBeGreaterThan(1);
  });

  it('cascades the element when no open spot exists, never onto the exact same place or the page centre', () => {
    const wall: JournalElement = {
      id: 'wall', type: 'sticker', stickerId: 'sunburst', x: 0, y: 0, w: 100, h: 100, rotation: 0, zIndex: 1,
    } as JournalElement;
    const f = fixture([TODAY], { pageExtra: { elements: [wall] } });
    const el = planQuickAdd({ ...f, today: TODAY, payload: note })!.element;
    expect(el.x).toBeGreaterThanOrEqual(0);
    expect(el.x + el.w).toBeLessThanOrEqual(100);
    expect(el.y).toBeLessThan(50);
  });

  it('skips a layout slot that a free-standing element already covers', () => {
    const map = {
      id: 'm', type: 'map', x: 8, y: 10, w: 84, h: 52, rotation: 0, zIndex: 1, style: 'taped',
    } as JournalElement;
    const f = fixture([TODAY], { pageExtra: { layoutId: 'photo-note.v1', elements: [map] } });
    const el = planQuickAdd({ ...f, today: TODAY, payload: { kind: 'photo', attachmentId: 'a' } })!.element;
    expect(el.slotId).toBeUndefined();
    const overlap = el.x < map.x + map.w && el.x + el.w > map.x && el.y < map.y + map.h && el.y + el.h > map.y;
    expect(overlap).toBe(false);
  });
});
