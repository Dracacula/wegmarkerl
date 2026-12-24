import { useRef, type PointerEvent } from 'react';

/** Selection is read at pointerdown: the press that selects must not also run `action`. */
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
