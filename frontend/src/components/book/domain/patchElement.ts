import type { JournalDocumentV2, JournalElement } from './chapterDocument';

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
      i === pageIndex ? { ...p, elements: p.elements.map((el) => (el.id === elementId ? fn(el) : el)) } : p
    ),
  };
}
