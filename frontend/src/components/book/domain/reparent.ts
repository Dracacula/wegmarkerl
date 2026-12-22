import { CHAPTER_LIMITS } from '../config/stage';
import { markUserArranged } from './chapterDocument';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterTypes';
import { findLayout } from './catalog';
import { clampMove, type ElementRect, type Point2D } from './geometry';
import { clearHeaderBand } from './headerBand';
import { topZ } from './values';

export type Side = 'left' | 'right';
export interface DropTarget {
  pageId: string;
  box: ElementRect;
}
export interface Carry {
  elementId: string;
  fromPageId: string;
  originBox: ElementRect;
}

const BOX_EPS = 1e-3;

export function dropTarget(
  pointerInBook: Point2D,
  spread: { left?: ElementRect; right?: ElementRect },
): Side | null {
  const inside = (r?: ElementRect) =>
    !!r &&
    pointerInBook.x >= r.x &&
    pointerInBook.x < r.x + r.w &&
    pointerInBook.y >= r.y &&
    pointerInBook.y < r.y + r.h;
  if (inside(spread.left)) return 'left';
  if (inside(spread.right)) return 'right';
  return null;
}

function sameBox(a: ElementRect, b: ElementRect): boolean {
  return (
    Math.abs(a.x - b.x) < BOX_EPS &&
    Math.abs(a.y - b.y) < BOX_EPS &&
    Math.abs(a.w - b.w) < BOX_EPS &&
    Math.abs(a.h - b.h) < BOX_EPS
  );
}

/** An element whose box changed is free (§5.4) unless it still equals its slot rect. */
function releaseSlotIfMoved(
  page: JournalPageDocV2,
  el: JournalElement,
  before: JournalElement | undefined,
): JournalElement {
  if (!el.slotId || (before && sameBox(before, el))) return el;
  const slot = findLayout(page.layoutId)?.slots.find((s) => s.id === el.slotId);
  if (slot && sameBox(el, slot)) return el;
  const { slotId: _released, ...free } = el;
  return free as JournalElement;
}

function mapPage(
  doc: JournalDocumentV2,
  pageId: string,
  edit: (page: JournalPageDocV2) => JournalPageDocV2,
): JournalDocumentV2 {
  return { ...doc, pages: doc.pages.map((p) => (p.id === pageId ? edit(p) : p)) };
}

/** Every user edit (geometry, z-order, text) lands here so the page leaves auto-arrangement and, on a page without a layout, content stays out of the header band. */
export function commitPageElements(
  doc: JournalDocumentV2,
  pageId: string,
  elements: readonly JournalElement[],
): JournalDocumentV2 {
  return mapPage(doc, pageId, (page) =>
    clearHeaderBand(
      markUserArranged({
        ...page,
        elements: elements.map((el) =>
          releaseSlotIfMoved(page, el, page.elements.find((b) => b.id === el.id)),
        ),
      }),
    ),
  );
}

export function commitElement(
  doc: JournalDocumentV2,
  pageId: string,
  next: JournalElement,
): JournalDocumentV2 {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return doc;
  return commitPageElements(
    doc,
    pageId,
    page.elements.map((el) => (el.id === next.id ? next : el)),
  );
}

export function reparent(
  doc: JournalDocumentV2,
  elementId: string,
  fromPageId: string,
  toPageId: string,
  boxInTargetPct: ElementRect,
): JournalDocumentV2 {
  const from = doc.pages.find((p) => p.id === fromPageId);
  const to = doc.pages.find((p) => p.id === toPageId);
  const el = from?.elements.find((e) => e.id === elementId);
  if (!from || !to || !el) return doc;

  const box = clampMove({ x: boxInTargetPct.x, y: boxInTargetPct.y, w: el.w, h: el.h });
  const sameGeometry = sameBox(el, box);

  if (fromPageId === toPageId) {
    if (sameGeometry) return doc;
    return commitElement(doc, fromPageId, { ...el, ...box });
  }
  if (to.elements.length >= CHAPTER_LIMITS.elementsPerPage) return doc;

  const { slotId: _released, ...free } = el;
  const top = topZ(to.elements) + 1;
  const moved = { ...free, ...box, zIndex: top } as JournalElement;
  return {
    ...doc,
    pages: doc.pages.map((p) => {
      if (p.id === fromPageId) {
        return markUserArranged({ ...p, elements: p.elements.filter((e) => e.id !== elementId) });
      }
      if (p.id === toPageId) return clearHeaderBand(markUserArranged({ ...p, elements: [...p.elements, moved] }));
      return p;
    }),
  };
}

/** A null target (spine gap, outside the book, cancelled hold-turn) or one that cannot take the element returns it to its origin page. */
export function resolveDrop(
  doc: JournalDocumentV2,
  carry: Carry,
  target: DropTarget | null,
): JournalDocumentV2 {
  if (target) return reparent(doc, carry.elementId, carry.fromPageId, target.pageId, target.box);
  return reparent(doc, carry.elementId, carry.fromPageId, carry.fromPageId, carry.originBox);
}
