import type { SyntheticEvent } from 'react';

export type PointerKind = 'mouse' | 'pen' | 'touch';

export function pointerTypeOf(event: { pointerType: string }): PointerKind {
  return event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
}

/** Touch pointers are captured implicitly by the child under the finger; moving capture to the book fires lostpointercapture there, which bubbles up, so only a loss on the book itself ends a gesture. */
export function lostOwnCapture(event: SyntheticEvent<HTMLElement>): boolean {
  return event.target === event.currentTarget;
}

/** The click that ends a drag lands on whatever lay under the pointer and must not act there. */
export function swallowNextClick(): void {
  const stop = (event: Event) => event.stopPropagation();
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}
