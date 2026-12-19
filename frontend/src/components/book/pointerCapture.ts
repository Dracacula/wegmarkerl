import type { SyntheticEvent } from 'react';

/** Touch pointers are captured implicitly by the element under the finger. Moving capture to the book fires lostpointercapture on that child, which bubbles up here, so only a loss that hits the book itself ends a gesture. */
export function lostOwnCapture(event: SyntheticEvent<HTMLElement>): boolean {
  return event.target === event.currentTarget;
}
