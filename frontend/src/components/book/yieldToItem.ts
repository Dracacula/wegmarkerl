import { useRef, type MouseEvent, type PointerEvent } from 'react';

export const PAGE = '[data-testid="book-page"]';
export const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

/** Marks a control whose tap target reaches over the page; a press there goes to the item under it, if any. */
export const YIELDS_TO_ITEMS = 'data-yields-to-items';

/** The item on a design page under a press on such a control, or null when the control keeps the press. */
export function itemUnderControl(target: Element, x: number, y: number): Element | null {
  if (!target.closest(`[${YIELDS_TO_ITEMS}]`)) return null;
  const hit = document.elementsFromPoint?.(x, y).find((node) => node.closest('[data-element-id]'));
  const page = hit?.closest<HTMLElement>(PAGE);
  return hit && page?.dataset.mode === 'design' && !page.closest(TURN_LAYERS) ? hit : null;
}

/** Spread `props` on such a control; `keeps` says whether a click is its own. A click from the keyboard always is. */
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
