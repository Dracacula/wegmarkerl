import { CHAPTER_LIMITS } from '../config/stage';
import {
  FILL_MODES,
  JOURNAL_SCHEMA_VERSION,
  PAGE_KINDS,
  type ArrangedBy,
  type FillMode,
  type JournalDocumentV2,
  type JournalElement,
  type JournalPageDocV2,
  type PageKind,
} from './chapterTypes';
import { createClientId } from './elementDefaults';
import { normalizeElement, type SeenElements } from './elementSanitize';

export * from './chapterTypes';
export { createClientId, createDefaultElement, findOpenSlotOnPage, getMaxZIndex, STICKER_DEFAULT_ASPECTS, STICKER_DEFAULT_COLORS } from './elementDefaults';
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

export function markUserArranged(page: JournalPageDocV2): JournalPageDocV2 {
  return page.arrangedBy === 'user' ? page : { ...page, arrangedBy: 'user' };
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

function pageKindOf(raw: unknown): PageKind | null {
  return typeof raw === 'string' && (PAGE_KINDS as readonly string[]).includes(raw)
    ? (raw as PageKind)
    : null;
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
  const fillMode: FillMode =
    !isV1 && typeof obj.fillMode === 'string' && (FILL_MODES as readonly string[]).includes(obj.fillMode)
      ? (obj.fillMode as FillMode)
      : 'autopilot';

  const seen: SeenElements = { ids: new Set(), mapDayKeys: new Set(), stampKeys: new Set() };
  const pages: JournalPageDocV2[] = [];
  let openerPending = isV1 && generatedDayKeys.includes(INTRO_KEY);

  if (Array.isArray(obj.pages)) {
    for (const rawPage of obj.pages) {
      if (pages.length >= CHAPTER_LIMITS.pages) break;
      if (!rawPage || typeof rawPage !== 'object') continue;
      const pObj = rawPage as Record<string, unknown>;
      const pageId =
        typeof pObj.id === 'string' && pObj.id.trim().length > 0 && pObj.id.length <= MAX_KEY_CHARS
          ? pObj.id.trim()
          : createClientId();
      const dayId =
        typeof pObj.dayId === 'string' && pObj.dayId.trim().length > 0 ? pObj.dayId.trim() : null;
      const dayNumber =
        typeof pObj.dayNumber === 'number' && Number.isInteger(pObj.dayNumber) && pObj.dayNumber > 0
          ? pObj.dayNumber
          : null;

      let kind = isV1 ? null : pageKindOf(pObj.kind);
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

      const elements: JournalElement[] = [];
      if (Array.isArray(pObj.elements)) {
        for (let i = 0; i < pObj.elements.length; i++) {
          if (elements.length >= CHAPTER_LIMITS.elementsPerPage) break;
          const norm = normalizeElement(pObj.elements[i], seen, i + 1);
          if (norm) elements.push(norm);
        }
      }

      pages.push({
        id: pageId,
        kind,
        ...(dayId !== null ? { dayId } : {}),
        ...(dayNumber !== null ? { dayNumber } : {}),
        ...(layoutId !== null ? { layoutId } : {}),
        arrangedBy,
        ...(pObj.manuallyPositioned === true ? { manuallyPositioned: true } : {}),
        elements,
      });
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

