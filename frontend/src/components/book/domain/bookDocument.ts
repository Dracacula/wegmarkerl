import { BOOK_LIMITS } from '../config/stage';
import { BOOK_DECOR_TYPES } from './bookScope';
import { sanitizeMarkers, type JournalMarker } from './bookMarkers';
import { BOOKPLATE_OPTIONS, CONTENTS_OPTIONS, COVER_OPTIONS, DIVIDERS, TAB_COLOURS } from './catalog';
import { sanitizeElementList, type JournalElement } from './chapterDocument';
import { parsePhotoFit, type PhotoFit } from './photoFit';
import { cleanText, finite, GUID, isRecord, oneOf, parseRecord } from './values';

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
  days?: 'none' | 'current' | 'all' | null;
  chapters: Record<string, JournalBookChapterEntry>;
  decor: JournalElement[];
}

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

function decorList(raw: unknown): JournalElement[] {
  return sanitizeElementList(raw, BOOK_LIMITS.decorElements).filter((el) => BOOK_DECOR_TYPES.includes(el.type));
}

function ribbonOf(raw: unknown): JournalBookRibbon | undefined {
  if (!isRecord(raw)) return undefined;
  const { x, colour } = raw;
  const ribbon: JournalBookRibbon = {
    ...(finite(x) && Math.abs(x) <= RIBBON_X_LIMIT ? { x } : {}),
    ...(typeof colour === 'string' && TAB_COLOURS.includes(colour) ? { colour } : {}),
  };
  return Object.keys(ribbon).length > 0 ? ribbon : undefined;
}

type Raw = Record<string, unknown>;

const recordOrEmpty = (raw: unknown): Raw => (isRecord(raw) ? raw : {});

function parseCover(cover: Raw, fallback: JournalBookCover): JournalBookCover {
  const title = cleanText(cover.title, BOOK_LIMITS.textChars);
  const nameLine = cleanText(cover.nameLine, BOOK_LIMITS.textChars);
  const photo = typeof cover.photoAttachmentId === 'string' ? cover.photoAttachmentId : undefined;
  const photoFit = photo ? parsePhotoFit(cover.photoFit) : undefined;
  return {
    ...(title !== undefined ? { title } : {}),
    ...(nameLine !== undefined ? { nameLine } : {}),
    linen: oneOf(cover.linen, COVER_OPTIONS.linens, fallback.linen),
    foil: oneOf(cover.foil, COVER_OPTIONS.foils, fallback.foil),
    emblem: oneOf(cover.emblem, COVER_OPTIONS.emblems, fallback.emblem),
    front: oneOf(cover.front, COVER_OPTIONS.fronts, fallback.front),
    labelShape: oneOf(cover.labelShape, COVER_OPTIONS.labelShapes, fallback.labelShape),
    labelPaper: oneOf(cover.labelPaper, COVER_OPTIONS.labelPapers, fallback.labelPaper),
    windowShape: oneOf(cover.windowShape, COVER_OPTIONS.windowShapes, fallback.windowShape),
    ...(photo ? { photoAttachmentId: photo } : {}),
    ...(photoFit ? { photoFit } : {}),
  };
}

function parseBookplate(bookplate: Raw, fallback: JournalBookplate): JournalBookplate {
  const nameOverride = cleanText(bookplate.nameOverride, BOOK_LIMITS.textChars);
  const note = cleanText(bookplate.note, BOOK_LIMITS.textChars);
  return {
    ...(nameOverride !== undefined ? { nameOverride } : {}),
    design: oneOf(bookplate.design, BOOKPLATE_OPTIONS.designs, fallback.design),
    ...(note !== undefined ? { note } : {}),
    decor: decorList(bookplate.decor),
  };
}

function chapterEntry(raw: Raw): JournalBookChapterEntry {
  const title = cleanText(raw.title, BOOK_LIMITS.textChars);
  const colour = typeof raw.colour === 'string' && TAB_COLOURS.includes(raw.colour) ? raw.colour : undefined;
  const divider = typeof raw.divider === 'string' && DIVIDERS.includes(raw.divider) ? raw.divider : undefined;
  return {
    ...(title !== undefined ? { title } : {}),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(colour ? { colour } : {}),
    ...(divider ? { divider } : {}),
  };
}

function chapterEntries(raw: unknown): Record<string, JournalBookChapterEntry> {
  const chapters: Record<string, JournalBookChapterEntry> = {};
  for (const [tripId, entry] of Object.entries(recordOrEmpty(raw))) {
    if (Object.keys(chapters).length >= BOOK_LIMITS.chapterEntries) break;
    if (GUID.test(tripId) && isRecord(entry)) chapters[tripId] = chapterEntry(entry);
  }
  return chapters;
}

function parseContents(contents: Raw, fallback: JournalBookContents): JournalBookContents {
  const heading = cleanText(contents.heading, BOOK_LIMITS.textChars);
  const dedication = cleanText(contents.dedication, BOOK_LIMITS.dedicationChars);
  const days = CONTENTS_OPTIONS.days.find((d) => d === contents.days) as JournalBookContents['days'] | undefined;
  const chapters = chapterEntries(contents.chapters);
  return {
    ...(heading !== undefined ? { heading } : {}),
    ...(dedication !== undefined ? { dedication } : {}),
    design: oneOf(contents.design, CONTENTS_OPTIONS.designs, fallback.design),
    ...(days ? { days } : {}),
    chapters,
    decor: decorList(contents.decor),
  };
}

export function parseBookDocument(json: string | null | undefined): JournalBookDocument {
  const fallback = defaultBookDocument();
  if (!json) return fallback;
  const parsed = parseRecord(json);
  if (!parsed) return fallback;
  const ribbon = ribbonOf(parsed.ribbon);

  return {
    version: BOOK_SCHEMA_VERSION,
    cover: parseCover(recordOrEmpty(parsed.cover), fallback.cover),
    bookplate: parseBookplate(recordOrEmpty(parsed.bookplate), fallback.bookplate),
    contents: parseContents(recordOrEmpty(parsed.contents), fallback.contents),
    markers: sanitizeMarkers(parsed.markers),
    ...(ribbon ? { ribbon } : {}),
  };
}

export function serializeBookDocument(doc: JournalBookDocument): string {
  return JSON.stringify(parseBookDocument(JSON.stringify(doc)));
}

export const isHiddenChapter = (book: JournalBookDocument, tripId: string): boolean => book.contents.chapters[tripId]?.hidden === true;

export function effectiveNameLine(doc: JournalBookDocument, displayName: string): string {
  return doc.cover.nameLine ?? displayName;
}

export function effectiveBookplateName(doc: JournalBookDocument, displayName: string): string {
  return doc.bookplate.nameOverride ?? effectiveNameLine(doc, displayName);
}
