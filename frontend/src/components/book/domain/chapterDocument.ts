import { CHAPTER_LIMITS } from '../config/stage';
import {
  FILL_MODES,
  JOURNAL_SCHEMA_VERSION,
  PAGE_KINDS,
  type ArrangedBy,
  type FillMode,
  type JournalDocumentV2,
  type JournalPageDocV2,
  type PageKind,
} from './chapterTypes';
import { createClientId } from './elementDefaults';
import { newSeenElements, sanitizeElementList, type SeenElements } from './elementSanitize';
import { clearHeaderBand } from './headerBand';
import { idString, oneOf, parseRecord, trimmedOrNull } from './values';

export * from './chapterTypes';
export { createClientId, createDefaultElement, findOpenSlotOnPage, isFreePaper, getMaxZIndex, STICKER_DEFAULT_ASPECTS, STICKER_DEFAULT_COLORS } from './elementDefaults';
export { sanitizeElementList } from './elementSanitize';

const INTRO_KEY = 'intro';
const MAX_KEY_CHARS = 64;
const MAX_DAY_KEYS = 500;

export function createEmptyChapterDocument(): JournalDocumentV2 {
  return {
    version: JOURNAL_SCHEMA_VERSION,
    fillMode: 'autopilot',
    generatedDayKeys: [],
    removedDayKeys: [],
    pages: [],
  };
}

/** Same rule as the server: a day without a resolved date is upcoming. `today` is always the server's date. */
export function isUpcoming(dayDate: string | null, today: string): boolean {
  return dayDate === null || dayDate > today;
}

function sanitizeKeys(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const k of raw) {
    if (keys.length >= max) break;
    if (typeof k === 'string' && k.trim().length > 0 && k.length <= MAX_KEY_CHARS && !seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
  }
  return keys;
}

function positiveInteger(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : null;
}

function pageKindOf(stored: unknown, dayId: string | null, openerPending: boolean): PageKind {
  return oneOf(stored, PAGE_KINDS, null) ?? (dayId !== null ? 'day' : openerPending ? 'opener' : 'custom');
}

function parsePage(raw: Record<string, unknown>, isV1: boolean, openerPending: boolean, seen: SeenElements): JournalPageDocV2 {
  const id = idString(raw.id, MAX_KEY_CHARS) ?? createClientId();
  const dayId = trimmedOrNull(raw.dayId);
  const dayNumber = positiveInteger(raw.dayNumber);
  const kind = pageKindOf(isV1 ? null : raw.kind, dayId, openerPending);
  const arrangedBy: ArrangedBy = !isV1 && raw.arrangedBy === 'auto' ? 'auto' : 'user';
  const layoutId = typeof raw.layoutId === 'string' && raw.layoutId.length > 0 && raw.layoutId.length <= MAX_KEY_CHARS ? raw.layoutId : null;
  const elements = sanitizeElementList(raw.elements, CHAPTER_LIMITS.elementsPerPage, seen);

  return clearHeaderBand({
    id,
    kind,
    ...(dayId !== null ? { dayId } : {}),
    ...(dayNumber !== null ? { dayNumber } : {}),
    ...(layoutId !== null ? { layoutId } : {}),
    arrangedBy,
    ...(raw.manuallyPositioned === true ? { manuallyPositioned: true } : {}),
    elements,
  });
}

/** `openerPending`: a version 1 intro page becomes the opener, which only the first page without a day can be. */
function parsePages(raw: unknown, isV1: boolean, openerPending: boolean): JournalPageDocV2[] {
  const seen = newSeenElements();
  const pages: JournalPageDocV2[] = [];
  for (const rawPage of Array.isArray(raw) ? raw : []) {
    if (pages.length >= CHAPTER_LIMITS.pages) break;
    if (!rawPage || typeof rawPage !== 'object') continue;
    const page = parsePage(rawPage as Record<string, unknown>, isV1, openerPending, seen);
    if (page.kind === 'opener') openerPending = false;
    pages.push(page);
  }
  return pages;
}

export function parseChapterDocument(json: string | null | undefined): JournalDocumentV2 {
  if (!json || typeof json !== 'string') return createEmptyChapterDocument();
  const obj = parseRecord(json);
  if (!obj) return createEmptyChapterDocument();
  // C# defaults a missing version to the current one; a present non-number is a malformed document.
  if (obj.version !== undefined && typeof obj.version !== 'number') return createEmptyChapterDocument();
  const isV1 = typeof obj.version === 'number' && obj.version < JOURNAL_SCHEMA_VERSION;
  const generatedDayKeys = sanitizeKeys(obj.generatedDayKeys, MAX_DAY_KEYS);

  return {
    version: JOURNAL_SCHEMA_VERSION,
    fillMode: isV1 ? 'autopilot' : oneOf<FillMode, FillMode>(obj.fillMode, FILL_MODES, 'autopilot'),
    generatedDayKeys,
    removedDayKeys: isV1 ? [] : sanitizeKeys(obj.removedDayKeys, MAX_DAY_KEYS),
    pages: parsePages(obj.pages, isV1, isV1 && generatedDayKeys.includes(INTRO_KEY)),
  };
}

export function serializeChapterDocument(doc: JournalDocumentV2): string {
  return JSON.stringify(parseChapterDocument(JSON.stringify(doc)));
}

