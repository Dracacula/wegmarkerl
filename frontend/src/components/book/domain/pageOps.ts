import { CHAPTER_LIMITS } from '../config/stage';
import { applyLayout } from './catalog';
import { createClientId, type FillMode, type JournalDocumentV2, type JournalPageDocV2 } from './chapterDocument';

export interface PageOpsDay {
  dayId: string;
  dayNumber: number | null;
}

export function canAddPage(doc: JournalDocumentV2): boolean {
  return doc.pages.length < CHAPTER_LIMITS.pages;
}

/** The server keeps these in trip-day order; a custom or hand-placed page stays with the page before it. */
const isMovableDayPage = (page: JournalPageDocV2, order: ReadonlyMap<string, number>): boolean =>
  page.kind === 'day' && page.manuallyPositioned !== true && page.dayId != null && order.has(page.dayId);

/** Returns the same document when the page limit refuses the new page or the anchor page is unknown. */
export function addPage(
  doc: JournalDocumentV2,
  afterPageId: string,
  kind: 'custom',
  layoutId?: string,
  id: string = createClientId()
): JournalDocumentV2 {
  const at = doc.pages.findIndex((page) => page.id === afterPageId);
  if (at < 0 || !canAddPage(doc)) return doc;
  const blank: JournalPageDocV2 = { id, kind, arrangedBy: 'user', elements: [] };
  const created = layoutId ? applyLayout(blank, layoutId) : blank;
  return { ...doc, pages: [...doc.pages.slice(0, at + 1), created, ...doc.pages.slice(at + 1)] };
}

/** The chapter opener stays; a deleted day page is remembered so the server does not draw it again. */
export function deletePage(doc: JournalDocumentV2, pageId: string): JournalDocumentV2 {
  const page = doc.pages.find((candidate) => candidate.id === pageId);
  if (!page || page.kind === 'opener') return doc;
  const removed = page.kind === 'day' && page.dayId && !doc.removedDayKeys.includes(page.dayId) ? [...doc.removedDayKeys, page.dayId] : doc.removedDayKeys;
  return { ...doc, removedDayKeys: removed, pages: doc.pages.filter((candidate) => candidate.id !== pageId) };
}

/** Removed days that the trip still has, in trip order. */
export function removedDays<D extends PageOpsDay>(doc: JournalDocumentV2, days: readonly D[]): D[] {
  return days.filter((day) => doc.removedDayKeys.includes(day.dayId));
}

/** An empty `auto` day page that the server fills on its next read: nothing is filled here. */
export function restoreDayPage(doc: JournalDocumentV2, dayKey: string, days: readonly PageOpsDay[]): JournalDocumentV2 {
  const day = days.find((candidate) => candidate.dayId === dayKey);
  if (!day || !doc.removedDayKeys.includes(dayKey)) return doc;

  const withoutKeys = {
    removedDayKeys: doc.removedDayKeys.filter((key) => key !== dayKey),
    generatedDayKeys: doc.generatedDayKeys.filter((key) => key !== dayKey),
  };
  if (doc.pages.some((page) => page.kind === 'day' && page.dayId === dayKey)) return { ...doc, removedDayKeys: withoutKeys.removedDayKeys };
  if (!canAddPage(doc)) return doc;

  const order = new Map(days.map((candidate, index) => [candidate.dayId, index]));
  const target = order.get(dayKey)!;
  const later = doc.pages.findIndex((page) => isMovableDayPage(page, order) && order.get(page.dayId!)! > target);
  const restored: JournalPageDocV2 = { id: createClientId(), kind: 'day', dayId: dayKey, dayNumber: day.dayNumber, arrangedBy: 'auto', elements: [] };
  const at = later < 0 ? doc.pages.length : later;
  return { ...doc, ...withoutKeys, pages: [...doc.pages.slice(0, at), restored, ...doc.pages.slice(at)] };
}

/** Existing pages keep their arrangement; the mode only steers what the server does next. */
export function setFillMode(doc: JournalDocumentV2, mode: FillMode): JournalDocumentV2 {
  return doc.fillMode === mode ? doc : { ...doc, fillMode: mode };
}
