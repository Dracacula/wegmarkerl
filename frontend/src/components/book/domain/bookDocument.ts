import { BOOK_LIMITS } from '../config/stage';
import { BOOK_DECOR_TYPES } from './bookScope';
import { sanitizeMarkers, type JournalMarker } from './bookMarkers';
import { BOOKPLATE_OPTIONS, CONTENTS_OPTIONS, COVER_OPTIONS, DIVIDERS, TAB_COLOURS } from './catalog';
import { sanitizeElementList, type JournalElement } from './chapterDocument';
import { parsePhotoFit, type PhotoFit } from './photoFit';

export const BOOK_SCHEMA_VERSION = 3;

export interface JournalBookCover {
  title?: string | null;
  nameLine?: string | null;
  linen: string;
  foil: string;
  emblem: string;
  front: string;
  labelShape: string;
  labelPaper: string;
  windowShape: string;
  photoAttachmentId?: string | null;
  photoFit?: PhotoFit;
}

export interface JournalBookplate {
  nameOverride?: string | null;
  design: string;
  note?: string | null;
  decor: JournalElement[];
}

export interface JournalBookChapterEntry {
  title?: string | null;
  hidden?: boolean;
  colour?: string;
  divider?: string;
}

export interface JournalBookContents {
  heading?: string | null;
  dedication?: string | null;
  design: string;
  /** Absent or null leaves the choice to the renderer. */
  days?: 'none' | 'current' | 'all' | null;
  chapters: Record<string, JournalBookChapterEntry>;
  decor: JournalElement[];
}

/** The today ribbon: `x` is its rest place, percent of the page width from the spine, negative on the left page. */
export interface JournalBookRibbon {
  x?: number;
  colour?: string;
}

export const RIBBON_X_LIMIT = 100;

export interface JournalBookDocument {
  version: 3;
  cover: JournalBookCover;
  bookplate: JournalBookplate;
  contents: JournalBookContents;
  markers: JournalMarker[];
  ribbon?: JournalBookRibbon;
}

export type { JournalMarker } from './bookMarkers';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function defaultBookDocument(): JournalBookDocument {
  return {
    version: BOOK_SCHEMA_VERSION,
    cover: {
      linen: COVER_OPTIONS.linens[0],
      foil: COVER_OPTIONS.foils[0],
      emblem: COVER_OPTIONS.emblems[0],
      front: COVER_OPTIONS.fronts[0],
      labelShape: COVER_OPTIONS.labelShapes[0],
      labelPaper: COVER_OPTIONS.labelPapers[0],
      windowShape: COVER_OPTIONS.windowShapes[0],
    },
    bookplate: { design: BOOKPLATE_OPTIONS.designs[0], decor: [] },
    contents: { design: CONTENTS_OPTIONS.designs[0], chapters: {}, decor: [] },
    markers: [],
  };
}

function text(raw: unknown, max: number): string | undefined {
  return typeof raw === 'string' ? raw.replaceAll('\0', '').slice(0, max) : undefined;
}

function option(raw: unknown, allowed: readonly string[], fallback: string): string {
  return typeof raw === 'string' && allowed.includes(raw) ? raw : fallback;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

function decorList(raw: unknown): JournalElement[] {
  return sanitizeElementList(raw, BOOK_LIMITS.decorElements).filter((el) => BOOK_DECOR_TYPES.includes(el.type));
}

function ribbonOf(raw: unknown): JournalBookRibbon | undefined {
  if (!isRecord(raw)) return undefined;
  const { x, colour } = raw;
  const ribbon: JournalBookRibbon = {
    ...(typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= RIBBON_X_LIMIT ? { x } : {}),
    ...(typeof colour === 'string' && TAB_COLOURS.includes(colour) ? { colour } : {}),
  };
  return Object.keys(ribbon).length > 0 ? ribbon : undefined;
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
  const photoFit = photo ? parsePhotoFit(cover.photoFit) : undefined;
  const days = CONTENTS_OPTIONS.days.find((d) => d === contents.days) as JournalBookContents['days'] | undefined;
  const nameOverride = text(bookplate.nameOverride, BOOK_LIMITS.textChars);
  const note = text(bookplate.note, BOOK_LIMITS.textChars);
  const heading = text(contents.heading, BOOK_LIMITS.textChars);
  const dedication = text(contents.dedication, BOOK_LIMITS.dedicationChars);
  const ribbon = ribbonOf(parsed.ribbon);

  const chapters: Record<string, JournalBookChapterEntry> = {};
  if (isRecord(contents.chapters)) {
    for (const [tripId, raw] of Object.entries(contents.chapters)) {
      if (Object.keys(chapters).length >= BOOK_LIMITS.chapterEntries) break;
      if (!GUID.test(tripId) || !isRecord(raw)) continue;
      const entryTitle = text(raw.title, BOOK_LIMITS.textChars);
      const colour = typeof raw.colour === 'string' && TAB_COLOURS.includes(raw.colour) ? raw.colour : undefined;
      const divider = typeof raw.divider === 'string' && DIVIDERS.includes(raw.divider) ? raw.divider : undefined;
      chapters[tripId] = {
        ...(entryTitle !== undefined ? { title: entryTitle } : {}),
        ...(raw.hidden === true ? { hidden: true } : {}),
        ...(colour ? { colour } : {}),
        ...(divider ? { divider } : {}),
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
      labelShape: option(cover.labelShape, COVER_OPTIONS.labelShapes, fallback.cover.labelShape),
      labelPaper: option(cover.labelPaper, COVER_OPTIONS.labelPapers, fallback.cover.labelPaper),
      windowShape: option(cover.windowShape, COVER_OPTIONS.windowShapes, fallback.cover.windowShape),
      ...(photo ? { photoAttachmentId: photo } : {}),
      ...(photoFit ? { photoFit } : {}),
    },
    bookplate: {
      ...(nameOverride !== undefined ? { nameOverride } : {}),
      design: option(bookplate.design, BOOKPLATE_OPTIONS.designs, fallback.bookplate.design),
      ...(note !== undefined ? { note } : {}),
      decor: decorList(bookplate.decor),
    },
    contents: {
      ...(heading !== undefined ? { heading } : {}),
      ...(dedication !== undefined ? { dedication } : {}),
      design: option(contents.design, CONTENTS_OPTIONS.designs, fallback.contents.design),
      ...(days ? { days } : {}),
      chapters,
      decor: decorList(contents.decor),
    },
    markers: sanitizeMarkers(parsed.markers),
    ...(ribbon ? { ribbon } : {}),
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
