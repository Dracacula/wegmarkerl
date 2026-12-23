import { useMemo, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { MARKER_GHOST } from '../config/markerKinds';
import { decide, type Input } from '../domain/gestures';
import { pointerTypeOf, swallowNextClick } from '../pointer';
import { leafPercent, leafUnder } from './markerDragRules';
import { stripIdentity } from './carry';

interface TileSession {
  pointerId: number;
  pointer: Input['pointer'];
  kind: string;
  node: HTMLElement;
  start: { x: number; y: number };
  ghost?: HTMLElement;
}

const LEAF_KEY = '[data-marker-leaf-key]';

function tileGhost(node: HTMLElement, kind: string): HTMLElement {
  const box = node.getBoundingClientRect();
  const ghost = node.cloneNode(true) as HTMLElement;
  stripIdentity(ghost);
  ghost.removeAttribute('data-marker-tile');
  ghost.setAttribute('data-marker-ghost', kind);
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${box.width}px`, height: `${box.height}px`, pointerEvents: 'none', zIndex: MARKER_GHOST.zIndex, opacity: MARKER_GHOST.opacity });
  return ghost;
}

export type TileDrop = (kind: string, leafKey: string, point: { x: number; y: number }) => void;

/** Carries a tile out of the tray as a ghost and drops it on a leaf. */
export function useMarkerTileDrag(options: RefObject<{ onTileDrop?: TileDrop }>) {
  const tile = useRef<TileSession | null>(null);

  return useMemo(() => {
    const end = () => {
      tile.current?.ghost?.remove();
      tile.current = null;
    };
    return {
      end,
      owns: (pointerId: number) => tile.current?.pointerId === pointerId,
      active: () => tile.current !== null,
      press(node: HTMLElement, e: ReactPointerEvent<HTMLElement>) {
        const kind = node.dataset.markerTile;
        if (tile.current || !kind) return;
        tile.current = { pointerId: e.pointerId, pointer: pointerTypeOf(e), kind, node, start: { x: e.clientX, y: e.clientY } };
      },
      move(e: ReactPointerEvent<HTMLElement>) {
        const t = tile.current!;
        if (!t.ghost) {
          const decision = decide({ pointer: t.pointer, target: 'tray', dx: e.clientX - t.start.x, dy: e.clientY - t.start.y, pointers: 1 });
          if (decision !== 'drag') return;
          const ghost = tileGhost(t.node, t.kind);
          document.body.appendChild(ghost);
          t.ghost = ghost;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          window.getSelection()?.removeAllRanges();
        }
        const box = t.node.getBoundingClientRect();
        t.ghost.style.transform = `translate(${e.clientX - box.width / 2}px, ${e.clientY - box.height / 2}px)`;
      },
      drop(e: ReactPointerEvent<HTMLElement>) {
        const t = tile.current!;
        const dropped = t.ghost !== undefined;
        end();
        if (!dropped) return;
        // The drag ends on the section, so the tile's own click would add a second marker.
        swallowNextClick();
        const hit = leafUnder(e.currentTarget.querySelectorAll<HTMLElement>(LEAF_KEY), e);
        if (hit) options.current?.onTileDrop?.(t.kind, hit.node.dataset.markerLeafKey ?? '', leafPercent(e, hit.box));
      },
      cancel(): boolean {
        const carrying = tile.current?.ghost !== undefined;
        end();
        return carrying;
      },
    };
  }, [options]);
}
