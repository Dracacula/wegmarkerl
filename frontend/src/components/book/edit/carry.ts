import { CARRIED_CLONE_ID, DESIGN } from '../config/design';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterTypes';
import { clampMove, pageUnderCentre, toPageSpace, type ElementRect, type Point2D } from '../domain/geometry';
import { dropTarget, type DropTarget } from '../domain/reparent';
import { guidesFor, snapBox, type Guide } from '../domain/snapGuides';
import { BOOK_FRAME_NODE, DESIGN_PAGE, PAGE, TURN_LAYERS } from '../selectors';
import type { EdgeBounds } from './holdEdge';


export interface PageInfo {
  tripId: string;
  pageId: string | undefined;
  rect: DOMRect;
}

export function designPages(section: HTMLElement): PageInfo[] {
  return [...section.querySelectorAll<HTMLElement>(DESIGN_PAGE)]
    .filter((node) => !node.closest(TURN_LAYERS))
    .map((node) => ({ tripId: node.dataset.tripId ?? '', pageId: node.dataset.pageId, rect: node.getBoundingClientRect() }))
    .sort((a, b) => a.rect.left - b.rect.left);
}

export function bookBounds(pages: readonly PageInfo[]): EdgeBounds | null {
  if (pages.length === 0) return null;
  return {
    left: Math.min(...pages.map((p) => p.rect.left)),
    right: Math.max(...pages.map((p) => p.rect.right)),
    top: Math.min(...pages.map((p) => p.rect.top)),
    bottom: Math.max(...pages.map((p) => p.rect.bottom)),
  };
}

/** The book frame is scaled as one; carried items live in its unscaled space. */
export function frameSpace(section: HTMLElement) {
  const frame = section.querySelector<HTMLElement>(BOOK_FRAME_NODE);
  const box = frame?.getBoundingClientRect();
  const scale = frame && box && frame.offsetWidth > 0 ? box.width / frame.offsetWidth : 1;
  const left = box?.left ?? 0;
  const top = box?.top ?? 0;
  return {
    frame,
    point: (x: number, y: number): Point2D => ({ x: (x - left) / scale, y: (y - top) / scale }),
    rect: (r: DOMRect): ElementRect => ({ x: (r.left - left) / scale, y: (r.top - top) / scale, w: r.width / scale || PAGE_W, h: r.height / scale || PAGE_H }),
  };
}

/** A copy that stands in for a node while it is dragged must not be found in its place. */
export function stripIdentity(copy: HTMLElement): void {
  [copy, ...copy.querySelectorAll<HTMLElement>('[data-element-id], [data-testid]')].forEach((n) => {
    n.removeAttribute('data-element-id');
    n.removeAttribute('data-testid');
  });
}

export function carriedClone(node: HTMLElement, el: JournalElement): HTMLElement {
  const copy = node.cloneNode(true) as HTMLElement;
  const sources = node.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((canvas, i) => canvas.getContext('2d')?.drawImage(sources[i], 0, 0));
  stripIdentity(copy);
  Object.assign(copy.style, { left: '0', top: '0', width: '100%', height: '100%', transform: '', zIndex: '', position: 'absolute' });
  const holder = document.createElement('div');
  holder.dataset.testid = CARRIED_CLONE_ID;
  holder.setAttribute('aria-hidden', 'true');
  Object.assign(holder.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${(el.w / 100) * PAGE_W}px`,
    height: `${(el.h / 100) * PAGE_H}px`,
    pointerEvents: 'none',
    zIndex: '2000',
    color: 'var(--book-ink)',
    fontFamily: 'var(--font-serif)',
    filter: `drop-shadow(${DESIGN.carried.liftShadow})`,
  });
  holder.style.setProperty('--ju', node.closest<HTMLElement>(PAGE)?.style.getPropertyValue('--ju') ?? '');
  holder.appendChild(copy);
  return holder;
}

/** A tray item has no page node to copy: it is carried as a dashed paper card the size of the element it will become. */
export function trayGhost(label: string, el: JournalElement): HTMLElement {
  const holder = document.createElement('div');
  holder.dataset.testid = CARRIED_CLONE_ID;
  holder.setAttribute('aria-hidden', 'true');
  Object.assign(holder.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${(el.w / 100) * PAGE_W}px`,
    height: `${(el.h / 100) * PAGE_H}px`,
    pointerEvents: 'none',
    zIndex: '2000',
    filter: `drop-shadow(${DESIGN.carried.liftShadow})`,
  });
  const card = document.createElement('div');
  Object.assign(card.style, {
    width: '100%',
    height: '100%',
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    background: 'var(--book-pop)',
    border: DESIGN.ghost.border,
    color: 'var(--book-ink-2)',
    fontFamily: 'var(--font-sans)',
    fontWeight: '600',
    fontSize: `${DESIGN.ghost.fontPx}px`,
  });
  card.textContent = label;
  holder.appendChild(card);
  return holder;
}

export interface LocateInput {
  section: HTMLElement;
  /** Whether a page of this document may take the item. */
  accepts(pageTripId: string): boolean;
  element: JournalElement;
  /** Pointer offset inside the item, in frame units. */
  grab: Point2D;
  x: number;
  y: number;
  pageDoc(tripId: string, pageId: string): JournalPageDocV2 | undefined;
}

export interface Landing {
  target: (DropTarget & { tripId: string }) | null;
  hits: Guide[];
  /** Where the clone's top-left is drawn, in frame units. */
  at: Point2D;
  pageId: string | null;
}

/** Where a carried item would land for this pointer: the page under it, if its document may take the item, snapped; or nowhere. */
export function locate({ section, accepts, element, grab, x, y, pageDoc }: LocateInput): Landing {
  const space = frameSpace(section);
  const pointer = space.point(x, y);
  const pages = designPages(section);
  const rects = pages.map((p) => space.rect(p.rect));
  const topLeft = { x: pointer.x - grab.x, y: pointer.y - grab.y };
  const byCentre = pageUnderCentre(topLeft, element, rects);
  const side = dropTarget(pointer, { left: rects[0], right: rects[1] });
  const index = byCentre >= 0 ? byCentre : side === 'left' ? 0 : side === 'right' ? 1 : -1;
  const page = pages[index];
  if (!page || !page.pageId || !accepts(page.tripId)) return { target: null, hits: [], at: topLeft, pageId: null };

  const rect = rects[index];
  const raw = clampMove({ ...toPageSpace(topLeft, rect), w: element.w, h: element.h });
  const doc = pageDoc(page.tripId, page.pageId);
  const snapped = doc ? snapBox(raw, guidesFor(doc, element.id)) : { box: raw, hits: [] as Guide[] };
  return {
    target: { tripId: page.tripId, pageId: page.pageId, box: { ...snapped.box, w: element.w, h: element.h } },
    hits: snapped.hits,
    at: { x: rect.x + (snapped.box.x / 100) * rect.w, y: rect.y + (snapped.box.y / 100) * rect.h },
    pageId: page.pageId,
  };
}
