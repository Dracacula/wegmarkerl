import type { HandleId } from '../config/design';
import { PAGE_W } from '../config/stage';
import type { JournalDocumentV2, JournalElement } from '../domain/chapterDocument';
import type { ElementRect, Point2D } from '../domain/geometry';
import type { Input } from '../domain/gestures';
import { DRAG_IGNORED, ELEMENT, PAGE, TURN_LAYERS } from '../selectors';
import type { GuideStore } from './guideStore';

export interface ElementRef {
  tripId: string;
  pageId: string;
  elementId: string;
}

export interface DropResult {
  tripId: string;
  elementId: string;
  fromPageId: string;
  toPageId: string | null;
  toTripId: string | null;
  box: ElementRect;
  originBox: ElementRect;
}

export interface TrayDrop {
  tripId: string;
  type: string;
  value: string | undefined;
  toPageId: string;
  box: ElementRect;
}

export interface TrayDragSource {
  probe(type: string, value: string | undefined, tripId: string): JournalElement | null;
  onDrop(drop: TrayDrop): void;
}

export interface DragControllerOptions {
  enabled: boolean;
  selected: ElementRef | null;
  select(ref: ElementRef | null): void;
  getDoc(tripId: string): JournalDocumentV2 | undefined;
  update(tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2): void;
  commit(label: string): void;
  onCommit(result: DropResult): void;
  onHoldEdge(dir: 'next' | 'prev'): void;
  guides: GuideStore;
  tray?: TrayDragSource;
}

export type Phase = 'pending' | 'drag' | 'resize' | 'rotate' | 'pinch';

export interface Session {
  pointerId: number;
  pointer: Input['pointer'];
  target: Input['target'];
  handle?: HandleId;
  ref?: ElementRef;
  start: Point2D;
  last: Point2D;
  alt: boolean;
  phase: Phase;
  section: HTMLElement;
  downTarget: Element;
  startEl?: JournalElement;
  startDoc?: JournalDocumentV2;
  scale: number;
  center: Point2D;
  startAngle: number;
  grab: Point2D;
  clone?: HTMLElement;
  origin?: HTMLElement;
  pinch?: { ids: [number, number]; starts: [Point2D, Point2D] };
  tray?: { tripId: string; type: string; value: string | undefined; label: string; probe: JournalElement };
}

export function findElement(doc: JournalDocumentV2 | undefined, ref: ElementRef): JournalElement | undefined {
  return doc?.pages.find((p) => p.id === ref.pageId)?.elements.find((e) => e.id === ref.elementId);
}

/** What a press on a design page takes hold of; null when the page does not take it. */
export function pagePress(target: Element, selected: ElementRef | null): Pick<Session, 'target' | 'handle' | 'ref' | 'scale'> | null {
  if (target.closest(DRAG_IGNORED)) return null;
  const page = target.closest<HTMLElement>(PAGE);
  if (!page || page.dataset.mode !== 'design' || page.closest(TURN_LAYERS)) return null;

  const handleNode = target.closest<HTMLElement>('[data-handle]');
  const elementId = target.closest<HTMLElement>(ELEMENT)?.dataset.elementId;
  const tripId = page.dataset.tripId ?? '';
  const pageId = page.dataset.pageId ?? '';
  let kind: Input['target'] = 'paper';
  let ref: ElementRef | undefined;
  if (handleNode && selected) {
    kind = 'handle';
    ref = selected;
  } else if (elementId && pageId) {
    ref = { tripId, pageId, elementId };
    kind = selected && selected.pageId === pageId && selected.elementId === elementId ? 'selected-item' : 'item';
  }
  return { target: kind, handle: handleNode?.dataset.handle as HandleId | undefined, ref, scale: page.getBoundingClientRect().width / PAGE_W || 1 };
}

/** A second finger on a touched, selected element turns the press into a pinch. */
export function isSecondFinger(current: Pick<Session, 'phase' | 'pointer' | 'target' | 'pointerId'>, event: { pointerType: string; pointerId: number }): boolean {
  return current.phase === 'pending' && current.pointer === 'touch' && current.target === 'selected-item' && event.pointerType === 'touch' && event.pointerId !== current.pointerId;
}
