import { addElementToPage, placeElementAt } from './trayItems';
import { BOOK_SCOPE_ID, CROSS_DOCUMENT_TYPES } from './bookScope';
import type { ElementRect } from './geometry';
import type { JournalDocumentV2 } from './chapterTypes';
import { commitPageElements } from './reparent';
import { topZ } from './values';

/**
 * Whether a carried element may land on a page of another document. Only the book and a chapter exchange anything, and only generic decor:
 * trip-bound elements (map, stops, stamp, a trip's photos) never enter the book, and the book's photos never enter a chapter.
 */
export function mayLandIn(type: string, fromScope: string, toScope: string): boolean {
  if (fromScope === toScope) return true;
  const exactlyOneIsBook = (fromScope === BOOK_SCOPE_ID) !== (toScope === BOOK_SCOPE_ID);
  return exactlyOneIsBook && CROSS_DOCUMENT_TYPES.includes(type);
}

export interface CrossMove {
  from: JournalDocumentV2;
  to: JournalDocumentV2;
}

/** Takes the element off its page and puts it on a page of the other document in one step; null when the target page cannot hold it, so nothing is lost. */
export function moveElementAcross(
  from: JournalDocumentV2,
  fromPageId: string,
  elementId: string,
  to: JournalDocumentV2,
  toPageId: string,
  box: ElementRect
): CrossMove | null {
  const source = from.pages.find((p) => p.id === fromPageId);
  const element = source?.elements.find((e) => e.id === elementId);
  if (!source || !element) return null;
  const top = topZ(to.pages.find((p) => p.id === toPageId)?.elements ?? []) + 1;
  const added = addElementToPage(to, toPageId, placeElementAt({ ...element, zIndex: top }, box));
  if (added === to) return null;
  return {
    from: commitPageElements(from, fromPageId, source.elements.filter((e) => e.id !== elementId)),
    to: added,
  };
}
