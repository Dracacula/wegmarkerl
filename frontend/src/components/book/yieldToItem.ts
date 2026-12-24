import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { ELEMENT, PAGE, TURN_LAYERS } from './selectors';

export const YIELDS_TO_ITEMS = 'data-yields-to-items';

export function itemUnderControl(target: Element, x: number, y: number): Element | null {
  if (!target.closest(`[${YIELDS_TO_ITEMS}]`)) return null;
  const hit = document.elementsFromPoint?.(x, y).find((node) => node.closest(ELEMENT));
  const page = hit?.closest<HTMLElement>(PAGE);
  return hit && page?.dataset.mode === 'design' && !page.closest(TURN_LAYERS) ? hit : null;
}

/** A keyboard click (`detail === 0`) is always the control's own. */
export function useYieldingPress() {
  const yielded = useRef(false);
  return {
    props: {
      [YIELDS_TO_ITEMS]: 'true',
      onPointerDown: (event: PointerEvent) => {
        yielded.current = itemUnderControl(event.currentTarget, event.clientX, event.clientY) !== null;
      },
    },
    keeps: (event: MouseEvent) => event.detail === 0 || !yielded.current,
  };
}
