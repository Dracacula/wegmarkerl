import { useEffect, type RefObject } from 'react';
import { TEXT_FIELD } from '../selectors';

const SCROLLS = /auto|scroll/;

function scrollsAlong(axis: 'x' | 'y', from: Element, root: Element): boolean {
  for (let node: Element | null = from; node && node !== root; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (axis === 'x' ? SCROLLS.test(overflowX) && node.scrollWidth > node.clientWidth : SCROLLS.test(overflowY) && node.scrollHeight > node.clientHeight) return true;
  }
  return false;
}

/**
 * Chrome on Android runs a scroll of its own under every swipe, even where `touch-action` lets nothing move, and the first
 * tap in the half second after it only stops that scroll and never becomes a click. Only a swipe claimed on its first
 * `touchmove` has no such scroll, and React listens to `touchmove` passively, so this has to be a listener of its own.
 * `placedIn` must change whenever the element is built anew.
 */
export function useOwnTouch(root: RefObject<HTMLElement | null>, vertical: boolean, placedIn?: unknown): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let from: { x: number; y: number } | null = null;
    let claimed: boolean | null = null;
    const onStart = (event: TouchEvent) => {
      claimed = null;
      from = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    };
    const onMove = (event: TouchEvent) => {
      if (!from || event.touches.length !== 1 || !(event.target instanceof Element)) return;
      if (claimed === null) {
        const dx = Math.abs(event.touches[0].clientX - from.x);
        const dy = Math.abs(event.touches[0].clientY - from.y);
        if (dx === 0 && dy === 0) return;
        const axis = dx > dy ? 'x' : 'y';
        claimed = (axis === 'x' || vertical) && !event.target.closest(TEXT_FIELD) && !scrollsAlong(axis, event.target, el);
      }
      if (claimed && event.cancelable) event.preventDefault();
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
    };
  }, [root, vertical, placedIn]);
}
