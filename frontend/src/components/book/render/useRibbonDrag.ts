import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { BOOK_SCALE_VAR, RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { LeafSide } from '../domain/markerAdd';
import { movedRibbonX } from '../domain/ribbonPlacement';

interface Options {
  design: boolean;
  selected: boolean;
  x: number | undefined;
  /** The page that is today. */
  side: LeafSide;
  onSelect(): void;
  onMove(x: number): void;
}

const bookScale = (node: Element) =>
  Number(node.closest<HTMLElement>(`[style*="${BOOK_SCALE_VAR}"]`)?.style.getPropertyValue(BOOK_SCALE_VAR)) || 1;

/** The first press (for a finger: the first tap) selects the ribbon; the next one drags it sideways and reports where it was let go. */
export function useRibbonDrag({ design, selected, x, side, onSelect, onMove }: Options) {
  const session = useRef<{ pointerId: number; startX: number; scale: number; next?: number } | null>(null);
  const [dragged, setDragged] = useState<number>();

  const end = (event: ReactPointerEvent, keep: boolean) => {
    const current = session.current;
    if (!current || current.pointerId !== event.pointerId) return;
    session.current = null;
    setDragged(undefined);
    if (keep && selected && current.next !== undefined) onMove(current.next);
  };

  return {
    /** The position to draw while a drag runs. */
    x: selected && dragged !== undefined ? dragged : x,
    handlers: design
      ? {
          onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
            // A finger may be on its way to a page turn; its tap selects through the click.
            if (event.pointerType === 'touch' && !selected) return;
            event.stopPropagation();
            if (event.button !== 0) return;
            event.preventDefault();
            if (!selected) return onSelect();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            session.current = { pointerId: event.pointerId, startX: event.clientX, scale: bookScale(event.currentTarget) };
          },
          onPointerMove: (event: ReactPointerEvent) => {
            const current = session.current;
            if (!current || current.pointerId !== event.pointerId) return;
            const dx = event.clientX - current.startX;
            if (current.next === undefined && Math.abs(dx) < RIBBON.dragThresholdPx) return;
            current.next = movedRibbonX(x, side, (dx / current.scale / PAGE_W) * 100);
            setDragged(current.next);
          },
          onPointerUp: (event: ReactPointerEvent) => end(event, true),
          onPointerCancel: (event: ReactPointerEvent) => end(event, false),
          onLostPointerCapture: (event: ReactPointerEvent) => end(event, false),
        }
      : {},
  };
}

export type RibbonDrag = ReturnType<typeof useRibbonDrag>;
