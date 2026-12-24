import type { SyntheticEvent } from 'react';

export type PointerKind = 'mouse' | 'pen' | 'touch';

export function pointerTypeOf(event: { pointerType: string }): PointerKind {
  return event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
}

/** Moving an implicit touch capture fires lostpointercapture on the child, which bubbles; only the book's own loss ends a gesture. */
export function lostOwnCapture(event: SyntheticEvent<HTMLElement>): boolean {
  return event.target === event.currentTarget;
}

export function swallowNextClick(): void {
  const stop = (event: Event) => event.stopPropagation();
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}
