import type { RefObject } from 'react';
import type { JournalElement } from '../domain/chapterDocument';
import { mayLandIn } from '../domain/crossDocument';
import type { CornerHandle, EdgeHandle, Point2D } from '../domain/geometry';
import { pinchElement, resizeByHandle, rotateByPointer } from '../domain/handleEdit';
import { commitElement } from '../domain/reparent';
import { guidesFor } from '../domain/snapGuides';
import { bookBounds, designPages, locate } from './carry';
import type { DragControllerOptions, Session } from './dragSession';
import type { createHoldEdge } from './holdEdge';

type Options = RefObject<DragControllerOptions>;
type Pointers = ReadonlyMap<number, Point2D>;
type HoldEdge = ReturnType<typeof createHoldEdge>;

export function landing(s: Session, opts: Options) {
  const tripOf = () => s.tray?.tripId ?? s.ref!.tripId;
  return locate({
    section: s.section,
    accepts: (target) => (s.tray ? target === tripOf() : mayLandIn(s.startEl!.type, tripOf(), target)),
    element: s.startEl!,
    grab: s.grab,
    x: s.last.x,
    y: s.last.y,
    pageDoc: (tripId, pageId) => opts.current.getDoc(tripId)?.pages.find((p) => p.id === pageId),
  });
}

function paintCarry(s: Session, opts: Options, hold: HoldEdge) {
  const { target, hits, at, pageId } = landing(s, opts);
  const rotate = s.startEl?.rotation ? ` rotate(${s.startEl.rotation}deg)` : '';
  if (s.clone) s.clone.style.transform = `translate(${at.x}px, ${at.y}px)${rotate}`;
  opts.current.guides.set(pageId, target ? hits : []);
  hold.update(s.last.x, s.last.y, bookBounds(designPages(s.section)));
}

function paintHandle(s: Session, opts: Options, pointers: Pointers) {
  const { getDoc, update, guides } = opts.current;
  const ref = s.ref!;
  const el = s.startEl!;
  let next: JournalElement;
  if (s.phase === 'rotate') {
    next = rotateByPointer(el, s.startAngle, Math.atan2(s.last.y - s.center.y, s.last.x - s.center.x), s.alt);
  } else if (s.phase === 'pinch' && s.pinch) {
    const a = pointers.get(s.pinch.ids[0]);
    const b = pointers.get(s.pinch.ids[1]);
    if (!a || !b) return;
    next = pinchElement(el, s.pinch.starts, [a, b], s.scale);
  } else {
    const page = getDoc(ref.tripId)?.pages.find((p) => p.id === ref.pageId);
    const result = resizeByHandle(el, s.handle as CornerHandle | EdgeHandle, s.last.x - s.start.x, s.last.y - s.start.y, s.scale, page ? guidesFor(page, ref.elementId) : []);
    next = result.el;
    guides.set(ref.pageId, result.hits);
  }
  update(ref.tripId, (doc) => commitElement(doc, ref.pageId, next));
}

export function paint(s: Session, opts: Options, pointers: Pointers, hold: HoldEdge) {
  if (s.phase === 'drag') paintCarry(s, opts, hold);
  else paintHandle(s, opts, pointers);
}
