import { BOOK_LIMITS } from '../config/stage';
import { markerTextMax, type JournalMarker } from './bookMarkers';
import { DIVIDERS, MARKER_CATALOG, TAB_COLOURS } from './catalog';
import type { JournalBookChapterEntry, JournalBookContents, JournalBookCover, JournalBookDocument, JournalBookRibbon } from './bookDocument';

export type CoverTextField = 'title' | 'nameLine';
export type ContentsTextField = 'heading' | 'dedication';

/** One line of plain text: pasted line breaks and tabs become spaces, and the result stops at `max`. */
export function plainText(raw: string, max: number): string {
  const line = raw.replace(/[\r\n\t\u2028\u2029]+/g, ' ');
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

const blank = (text: string): string | undefined => (text.trim() === '' ? undefined : text);

/** An emptied field returns to what the book would show by itself, so it is stored as absent. */
function withText<T extends object, K extends keyof T>(target: T, field: K, text: string): T {
  const { [field]: _old, ...rest } = target;
  const value = blank(text);
  return (value === undefined ? rest : { ...rest, [field]: value }) as T;
}

export function withCover(doc: JournalBookDocument, patch: Partial<JournalBookCover>): JournalBookDocument {
  return { ...doc, cover: { ...doc.cover, ...patch } };
}

export function withCoverText(doc: JournalBookDocument, field: CoverTextField, text: string): JournalBookDocument {
  return { ...doc, cover: withText(doc.cover, field, plainText(text, BOOK_LIMITS.textChars)) };
}

/** A blank wording lets the plate follow the cover's name line again. */
export function withBookplateName(doc: JournalBookDocument, text: string): JournalBookDocument {
  return { ...doc, bookplate: withText(doc.bookplate, 'nameOverride', plainText(text, BOOK_LIMITS.textChars)) };
}

export function withBookplateNote(doc: JournalBookDocument, text: string): JournalBookDocument {
  return { ...doc, bookplate: withText(doc.bookplate, 'note', plainText(text, BOOK_LIMITS.textChars)) };
}

export function withBookplateDesign(doc: JournalBookDocument, design: string): JournalBookDocument {
  return { ...doc, bookplate: { ...doc.bookplate, design } };
}

export function withContentsText(doc: JournalBookDocument, field: ContentsTextField, text: string): JournalBookDocument {
  const max = field === 'dedication' ? BOOK_LIMITS.dedicationChars : BOOK_LIMITS.textChars;
  return { ...doc, contents: withText(doc.contents, field, plainText(text, max)) };
}

/** A chapter's own row title and its hidden flag; an entry left with nothing is dropped. */
export function withChapterEntry(
  doc: JournalBookDocument,
  tripId: string,
  patch: { title?: string; hidden?: boolean }
): JournalBookDocument {
  const current: JournalBookChapterEntry = doc.contents.chapters[tripId] ?? {};
  let next: JournalBookChapterEntry = { ...current };
  if (patch.title !== undefined) next = withText(next, 'title', plainText(patch.title, BOOK_LIMITS.textChars));
  if (patch.hidden !== undefined) {
    const { hidden: _hidden, ...rest } = next;
    next = patch.hidden ? { ...rest, hidden: true } : rest;
  }
  return withEntry(doc, tripId, next);
}

function withEntry(doc: JournalBookDocument, tripId: string, entry: JournalBookChapterEntry): JournalBookDocument {
  const { [tripId]: _gone, ...others } = doc.contents.chapters;
  const blank = entry.title === undefined && !entry.hidden && entry.colour === undefined && entry.divider === undefined;
  return { ...doc, contents: { ...doc.contents, chapters: blank ? others : { ...others, [tripId]: entry } } };
}

/** A chapter's tab colour and divider (`null` hands one back to the book's own choice); ids outside the catalog change nothing. */
export function withChapterTab(doc: JournalBookDocument, tripId: string, patch: { colour?: string | null; divider?: string | null }): JournalBookDocument {
  const known = (value: string | null | undefined, list: readonly string[]) => value === undefined || value === null || list.includes(value);
  if (!known(patch.colour, TAB_COLOURS) || !known(patch.divider, DIVIDERS)) return doc;
  const { colour: oldColour, divider: oldDivider, ...rest } = doc.contents.chapters[tripId] ?? {};
  const colour = patch.colour === undefined ? oldColour : (patch.colour ?? undefined);
  const divider = patch.divider === undefined ? oldDivider : (patch.divider ?? undefined);
  return withEntry(doc, tripId, { ...rest, ...(colour ? { colour } : {}), ...(divider ? { divider } : {}) });
}

/** The contents page's look: its design, and how many days it lists under the chapters (`null` hands that back to the auto rule). */
export function withContentsLook(doc: JournalBookDocument, patch: { design?: string; days?: JournalBookContents['days'] }): JournalBookDocument {
  const { days: _days, ...rest } = doc.contents;
  const days = patch.days === undefined ? doc.contents.days : patch.days;
  return { ...doc, contents: { ...rest, ...(patch.design !== undefined ? { design: patch.design } : {}), ...(days ? { days } : {}) } };
}

/** Adds a marker, or replaces the one with the same id where it stands; the list never passes the catalog maximum. */
export function withMarker(doc: JournalBookDocument, marker: JournalMarker): JournalBookDocument {
  const at = doc.markers.findIndex((m) => m.id === marker.id);
  if (at >= 0) return { ...doc, markers: doc.markers.map((m, i) => (i === at ? marker : m)) };
  if (doc.markers.length >= MARKER_CATALOG.max) return doc;
  return { ...doc, markers: [...doc.markers, marker] };
}

export function withoutMarker(doc: JournalBookDocument, id: string): JournalBookDocument {
  return doc.markers.some((m) => m.id === id) ? { ...doc, markers: doc.markers.filter((m) => m.id !== id) } : doc;
}

export function withMarkerPatch(doc: JournalBookDocument, id: string, patch: Partial<JournalMarker>): JournalBookDocument {
  return doc.markers.some((m) => m.id === id) ? { ...doc, markers: doc.markers.map((m) => (m.id === id ? { ...m, ...patch } : m)) } : doc;
}

export function withMarkerTitle(doc: JournalBookDocument, id: string, title: string): JournalBookDocument {
  return withMarkerPatch(doc, id, { title: title.slice(0, MARKER_CATALOG.stickyTitleMax) });
}

/** Moves a sticky to the end of the list, which draws it over the others. */
export function withMarkerRaised(doc: JournalBookDocument, id: string): JournalBookDocument {
  const marker = doc.markers.find((m) => m.id === id);
  if (marker?.kind !== 'sticky' || doc.markers[doc.markers.length - 1] === marker) return doc;
  return { ...doc, markers: [...doc.markers.filter((m) => m !== marker), marker] };
}

/** Sets a sticky's or tab's text, cut to what the document keeps. */
export function withMarkerText(doc: JournalBookDocument, id: string, text: string): JournalBookDocument {
  const marker = doc.markers.find((m) => m.id === id);
  return marker ? withMarkerPatch(doc, id, { text: text.slice(0, markerTextMax(marker.kind)) }) : doc;
}

export function withRibbon(doc: JournalBookDocument, patch: JournalBookRibbon): JournalBookDocument {
  const ribbon = { ...doc.ribbon, ...patch };
  return doc.ribbon?.x === ribbon.x && doc.ribbon?.colour === ribbon.colour ? doc : { ...doc, ribbon };
}
