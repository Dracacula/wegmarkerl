import { BOOK_LIMITS } from '../config/stage';
import { COVER_OPTIONS } from './catalog';
import { sanitizeElementList, type JournalElement } from './chapterDocument';

export const BOOK_SCHEMA_VERSION = 1;

export interface JournalBookCover {
  title?: string | null;
  nameLine?: string | null;
  linen: string;
  foil: string;
  emblem: string;
  front: string;
  photoAttachmentId?: string | null;
}

export interface JournalBookplate {
  nameOverride?: string | null;
}

export interface JournalBookChapterEntry {
  title?: string | null;
  hidden?: boolean;
}

export interface JournalBookContents {
  heading?: string | null;
  dedication?: string | null;
  chapters: Record<string, JournalBookChapterEntry>;
  decor: JournalElement[];
}

export interface JournalBookDocument {
  version: 1;
  cover: JournalBookCover;
  bookplate: JournalBookplate;
  contents: JournalBookContents;
}

const DECOR_TYPES: readonly string[] = ['photo', 'sticker'];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function defaultBookDocument(): JournalBookDocument {
  return {
    version: BOOK_SCHEMA_VERSION,
    cover: {
      linen: COVER_OPTIONS.linens[0],
      foil: COVER_OPTIONS.foils[0],
      emblem: COVER_OPTIONS.emblems[0],
      front: COVER_OPTIONS.fronts[0],
    },
    bookplate: {},
    contents: { chapters: {}, decor: [] },
  };
}

function text(raw: unknown, max: number): string | undefined {
  return typeof raw === 'string' ? raw.slice(0, max) : undefined;
}

function option(raw: unknown, allowed: readonly string[], fallback: string): string {
  return typeof raw === 'string' && allowed.includes(raw) ? raw : fallback;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

export function parseBookDocument(json: string | null | undefined): JournalBookDocument {
  const fallback = defaultBookDocument();
  if (!json) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fallback;
  }
  if (!isRecord(parsed)) return fallback;

  const cover = isRecord(parsed.cover) ? parsed.cover : {};
  const bookplate = isRecord(parsed.bookplate) ? parsed.bookplate : {};
  const contents = isRecord(parsed.contents) ? parsed.contents : {};

  const title = text(cover.title, BOOK_LIMITS.textChars);
  const nameLine = text(cover.nameLine, BOOK_LIMITS.textChars);
  const photo = typeof cover.photoAttachmentId === 'string' ? cover.photoAttachmentId : undefined;
  const nameOverride = text(bookplate.nameOverride, BOOK_LIMITS.textChars);
  const heading = text(contents.heading, BOOK_LIMITS.textChars);
  const dedication = text(contents.dedication, BOOK_LIMITS.dedicationChars);

  const chapters: Record<string, JournalBookChapterEntry> = {};
  if (isRecord(contents.chapters)) {
    for (const [tripId, raw] of Object.entries(contents.chapters)) {
      if (Object.keys(chapters).length >= BOOK_LIMITS.chapterEntries) break;
      if (!GUID.test(tripId) || !isRecord(raw)) continue;
      const entryTitle = text(raw.title, BOOK_LIMITS.textChars);
      chapters[tripId] = {
        ...(entryTitle !== undefined ? { title: entryTitle } : {}),
        ...(raw.hidden === true ? { hidden: true } : {}),
      };
    }
  }

  return {
    version: BOOK_SCHEMA_VERSION,
    cover: {
      ...(title !== undefined ? { title } : {}),
      ...(nameLine !== undefined ? { nameLine } : {}),
      linen: option(cover.linen, COVER_OPTIONS.linens, fallback.cover.linen),
      foil: option(cover.foil, COVER_OPTIONS.foils, fallback.cover.foil),
      emblem: option(cover.emblem, COVER_OPTIONS.emblems, fallback.cover.emblem),
      front: option(cover.front, COVER_OPTIONS.fronts, fallback.cover.front),
      ...(photo ? { photoAttachmentId: photo } : {}),
    },
    bookplate: nameOverride !== undefined ? { nameOverride } : {},
    contents: {
      ...(heading !== undefined ? { heading } : {}),
      ...(dedication !== undefined ? { dedication } : {}),
      chapters,
      decor: sanitizeElementList(contents.decor, BOOK_LIMITS.decorElements).filter((el) =>
        DECOR_TYPES.includes(el.type)
      ),
    },
  };
}

export function serializeBookDocument(doc: JournalBookDocument): string {
  return JSON.stringify(parseBookDocument(JSON.stringify(doc)));
}

export function effectiveNameLine(doc: JournalBookDocument, displayName: string): string {
  return doc.cover.nameLine ?? displayName;
}

export function effectiveBookplateName(doc: JournalBookDocument, displayName: string): string {
  return doc.bookplate.nameOverride ?? effectiveNameLine(doc, displayName);
}
