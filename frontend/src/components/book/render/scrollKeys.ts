import type { KeyboardEvent } from 'react';
import { clamp } from '../domain/values';

const STEPS: Record<string, (page: number, line: number) => number> = {
  ArrowUp: (_, line) => -line,
  ArrowDown: (_, line) => line,
  PageUp: (page) => -page,
  PageDown: (page) => page,
  ' ': (page) => page,
  Home: () => -Infinity,
  End: () => Infinity,
};

/** Scrolls by hand what does not have the focus itself. The page keys would turn the page of the book otherwise. */
export function scrollByKey(event: KeyboardEvent, scroller: HTMLElement, line: number): void {
  const step = STEPS[event.key];
  if (!step) return;
  event.preventDefault();
  const distance = step(scroller.clientHeight - line, line) * (event.key === ' ' && event.shiftKey ? -1 : 1);
  scroller.scrollTop = clamp(scroller.scrollTop + distance, 0, scroller.scrollHeight);
}
