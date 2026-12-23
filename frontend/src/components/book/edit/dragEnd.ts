import type { RefObject } from 'react';
import { decide } from '../domain/gestures';
import { landing } from './dragPaint';
import type { DragControllerOptions, DropResult, Session } from './dragSession';

type Options = RefObject<DragControllerOptions>;

/** A press that never moved far enough to drag: it selects, or clears on bare paper. */
export function tapPress(s: Session, opts: Options) {
  const { select } = opts.current;
  if (s.target === 'paper') select(null);
  else if (s.ref && s.target !== 'handle' && decide({ pointer: s.pointer, target: s.target, dx: s.last.x - s.start.x, dy: s.last.y - s.start.y, pointers: 1 }) === 'select') select(s.ref);
}

export function dropFromTray(s: Session, opts: Options, release: () => void) {
  const { tripId, type, value } = s.tray!;
  const drop = landing(s, opts);
  release();
  if (drop.target) opts.current.tray?.onDrop({ tripId, type, value, toPageId: drop.target.pageId, box: drop.target.box });
}

export function dropResult(ref: NonNullable<Session['ref']>, origin: NonNullable<Session['startEl']>, target: ReturnType<typeof landing>['target']): DropResult {
  const originBox = { x: origin.x, y: origin.y, w: origin.w, h: origin.h };
  return {
    tripId: ref.tripId,
    elementId: ref.elementId,
    fromPageId: ref.pageId,
    toPageId: target?.pageId ?? null,
    toTripId: target?.tripId ?? null,
    box: target?.box ?? originBox,
    originBox,
  };
}

export function dropElement(s: Session, opts: Options, release: () => void) {
  const { select, onCommit } = opts.current;
  const ref = s.ref!;
  const { target } = landing(s, opts);
  const result = dropResult(ref, s.startEl!, target);
  release();
  onCommit(result);
  if (target) select({ tripId: target.tripId, pageId: target.pageId, elementId: ref.elementId });
}
