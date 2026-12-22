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
import { newSeenElements, sanitizeElementList } from './elementSanitize';
import { clearHeaderBand } from './headerBand';
import { idString, oneOf, trimmedOrNull } from './values';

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

export function parseChapterDocument(json: string | null | undefined): JournalDocumentV2 {
  if (!json || typeof json !== 'string') return createEmptyChapterDocument();
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return createEmptyChapterDocument();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyChapterDocument();
  }
  const obj = parsed as Record<string, unknown>;
  // C# defaults a missing version to the current one; a present non-number is a malformed document.
  if (obj.version !== undefined && typeof obj.version !== 'number') return createEmptyChapterDocument();
  const isV1 = typeof obj.version === 'number' && obj.version < JOURNAL_SCHEMA_VERSION;

  const generatedDayKeys = sanitizeKeys(obj.generatedDayKeys, MAX_DAY_KEYS);
  const removedDayKeys = isV1 ? [] : sanitizeKeys(obj.removedDayKeys, MAX_DAY_KEYS);
  const fillMode: FillMode = isV1 ? 'autopilot' : oneOf(obj.fillMode, FILL_MODES, 'autopilot');

  const seen = newSeenElements();
  const pages: JournalPageDocV2[] = [];
  let openerPending = isV1 && generatedDayKeys.includes(INTRO_KEY);

  if (Array.isArray(obj.pages)) {
    for (const rawPage of obj.pages) {
      if (pages.length >= CHAPTER_LIMITS.pages) break;
      if (!rawPage || typeof rawPage !== 'object') continue;
      const pObj = rawPage as Record<string, unknown>;
      const pageId = idString(pObj.id, MAX_KEY_CHARS) ?? createClientId();
      const dayId = trimmedOrNull(pObj.dayId);
      const dayNumber =
        typeof pObj.dayNumber === 'number' && Number.isInteger(pObj.dayNumber) && pObj.dayNumber > 0
          ? pObj.dayNumber
          : null;

      let kind: PageKind | null = isV1 ? null : oneOf(pObj.kind, PAGE_KINDS, null);
      if (!kind) {
        if (dayId !== null) {
          kind = 'day';
        } else if (openerPending) {
          kind = 'opener';
          openerPending = false;
        } else {
          kind = 'custom';
        }
      }

      const arrangedBy: ArrangedBy = !isV1 && pObj.arrangedBy === 'auto' ? 'auto' : 'user';
      const layoutId =
        typeof pObj.layoutId === 'string' &&
        pObj.layoutId.length > 0 &&
        pObj.layoutId.length <= MAX_KEY_CHARS
          ? pObj.layoutId
          : null;

      const elements = sanitizeElementList(pObj.elements, CHAPTER_LIMITS.elementsPerPage, seen);

      pages.push(clearHeaderBand({
        id: pageId,
        kind,
        ...(dayId !== null ? { dayId } : {}),
        ...(dayNumber !== null ? { dayNumber } : {}),
        ...(layoutId !== null ? { layoutId } : {}),
        arrangedBy,
        ...(pObj.manuallyPositioned === true ? { manuallyPositioned: true } : {}),
        elements,
      }));
    }
  }

  return {
    version: JOURNAL_SCHEMA_VERSION,
    fillMode,
    generatedDayKeys,
    removedDayKeys,
    pages,
  };
}

export function serializeChapterDocument(doc: JournalDocumentV2): string {
  return JSON.stringify(parseChapterDocument(JSON.stringify(doc)));
}

