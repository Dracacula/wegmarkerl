import type { KeyboardEvent } from 'react';

/** The option an arrow key moves a radio group to, wrapping around; null for any other key, which is left alone. */
export function radioArrowTarget<T>(event: Pick<KeyboardEvent, 'key' | 'preventDefault'>, options: readonly T[], from: number): T | null {
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
  if (step === 0) return null;
  event.preventDefault();
  return options[(from + step + options.length) % options.length];
}
