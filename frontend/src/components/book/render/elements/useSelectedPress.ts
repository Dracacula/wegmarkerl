import { useRef, type PointerEvent } from 'react';

/** Runs `action` on a click of an already selected element. Selection is read at pointerdown: the press that selects must not also act. */
export function useSelectedPress(action: () => void) {
  const pressedSelected = useRef(false);
  return {
    onPointerDown: (e: PointerEvent) => {
      pressedSelected.current = e.currentTarget.closest('[data-element-id]')?.getAttribute('data-selected') === 'true';
    },
    onClick: () => {
      if (pressedSelected.current) action();
      pressedSelected.current = false;
    },
  };
}
