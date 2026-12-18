import { CHAPTER_LIMITS } from '../config/stage';
import { applyLayout, findLayout } from './catalog';
import { createClientId, type FillMode, type JournalDocumentV2, type JournalElementType, type JournalPageDocV2 } from './chapterDocument';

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

export function deletePage(doc: JournalDocumentV2, pageId: string): JournalDocumentV2 {
  const page = doc.pages.find((candidate) => candidate.id === pageId);
  if (!page || page.kind === 'opener') return doc;
  const removed = page.kind === 'day' && page.dayId && !doc.removedDayKeys.includes(page.dayId) ? [...doc.removedDayKeys, page.dayId] : doc.removedDayKeys;
  return { ...doc, removedDayKeys: removed, pages: doc.pages.filter((candidate) => candidate.id !== pageId) };
}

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
  const behindOpener = doc.pages.map((page) => page.kind).lastIndexOf('opener') + 1;
  const at = Math.max(behindOpener, later < 0 ? doc.pages.length : later);
  return { ...doc, ...withoutKeys, pages: [...doc.pages.slice(0, at), restored, ...doc.pages.slice(at)] };
}

/** Existing pages keep their arrangement; the mode only steers what the server does next. */
export function setFillMode(doc: JournalDocumentV2, mode: FillMode): JournalDocumentV2 {
  return doc.fillMode === mode ? doc : { ...doc, fillMode: mode };
}

/** The chapter keeps one map per day and one stamp per country; a copy would lose them on save. */
const SINGLE_USE_TYPES: readonly JournalElementType[] = ['map', 'stamp'];

export function isSingleUseElement(type: JournalElementType): boolean {
  return SINGLE_USE_TYPES.includes(type);
}

export function duplicatePage(doc: JournalDocumentV2, pageId: string, id: string = createClientId()): JournalDocumentV2 {
  const at = doc.pages.findIndex((page) => page.id === pageId);
  const source = doc.pages[at];
  if (!source || source.kind === 'opener' || !canAddPage(doc)) return doc;
  const copy: JournalPageDocV2 = {
    id,
    kind: 'custom',
    layoutId: source.layoutId,
    arrangedBy: 'user',
    elements: source.elements
      .filter((element) => !isSingleUseElement(element.type))
      .map((element) => ({ ...structuredClone(element), id: createClientId() })),
  };
  return { ...doc, pages: [...doc.pages.slice(0, at + 1), copy, ...doc.pages.slice(at + 1)] };
}

export function movePage(doc: JournalDocumentV2, pageId: string, direction: -1 | 1): JournalDocumentV2 {
  const at = doc.pages.findIndex((page) => page.id === pageId);
  const neighbour = doc.pages[at + direction];
  if (at < 0 || !neighbour || doc.pages[at].kind === 'opener' || neighbour.kind === 'opener') return doc;
  const pages = [...doc.pages];
  pages[at + direction] = { ...doc.pages[at], manuallyPositioned: true };
  pages[at] = neighbour;
  return { ...doc, pages };
}

export function canArrangeAgain(doc: JournalDocumentV2, page: JournalPageDocV2): boolean {
  return page.kind === 'day' && page.arrangedBy === 'user' && doc.fillMode !== 'manual';
}

export function arrangePageAgain(doc: JournalDocumentV2, pageId: string, layoutId: string): JournalDocumentV2 {
  const page = doc.pages.find((candidate) => candidate.id === pageId);
  if (!page || !canArrangeAgain(doc, page) || findLayout(layoutId) === undefined) return doc;
  const arranged: JournalPageDocV2 = { ...applyLayout(page, layoutId), arrangedBy: 'auto' };
  return { ...doc, pages: doc.pages.map((candidate) => (candidate.id === pageId ? arranged : candidate)) };
}

export function pageContents(page: JournalPageDocV2): Partial<Record<JournalElementType, number>> {
  const counts: Partial<Record<JournalElementType, number>> = {};
  for (const element of page.elements) counts[element.type] = (counts[element.type] ?? 0) + 1;
  return counts;
}
