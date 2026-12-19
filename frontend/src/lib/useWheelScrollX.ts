import { useCallback, useRef } from 'react';

export const LINE_HEIGHT_PX = 16;

function toPixels(event: WheelEvent, el: HTMLElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * LINE_HEIGHT_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * el.clientWidth;
  return event.deltaY;
}

function onWheel(event: WheelEvent) {
  const el = event.currentTarget as HTMLElement;
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  if (el.scrollWidth <= el.clientWidth || el.scrollHeight > el.clientHeight) return;
  const delta = toPixels(event, el);
  const max = el.scrollWidth - el.clientWidth;
  if ((delta < 0 && el.scrollLeft <= 0) || (delta > 0 && el.scrollLeft >= max)) return;
  el.scrollLeft = Math.min(max, Math.max(0, el.scrollLeft + delta));
  event.preventDefault();
}

/** Returns a ref callback: a vertical wheel scrolls an x-only overflow strip sideways. */
export function useWheelScrollX() {
  const current = useRef<HTMLElement | null>(null);
  return useCallback((node: HTMLElement | null) => {
    // React's onWheel is passive and cannot preventDefault, so the listener is attached by hand.
    current.current?.removeEventListener('wheel', onWheel);
    current.current = node;
    node?.addEventListener('wheel', onWheel, { passive: false });
  }, []);
}
