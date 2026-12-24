import type { JournalDocumentV2, JournalElement } from './chapterDocument';

/** The server never puts a migrated note on a link. Its marker goes with the old text, so an undo brings both back. An emptied note is no old note any more. */
function withFittingMarker(before: JournalElement, after: JournalElement): JournalElement {
  if (before.type !== 'note' || after.type !== 'note' || after.text === before.text) return after;
  if (!after.legacyNote && !after.legacyNoteEdited) return after;
  const { legacyNote: _unedited, legacyNoteEdited: _edited, ...rest } = after;
  return rest.text.trim() ? { ...rest, legacyNoteEdited: true } : rest;
}

export function patchPageElement(
  doc: JournalDocumentV2,
  pageIndex: number,
  elementId: string,
  fn: (cur: JournalElement) => JournalElement
): JournalDocumentV2 {
  const page = doc.pages[pageIndex];
  if (!page || !page.elements.some((el) => el.id === elementId)) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p, i) =>
      i === pageIndex ? { ...p, elements: p.elements.map((el) => (el.id === elementId ? withFittingMarker(el, fn(el)) : el)) } : p
    ),
  };
}
