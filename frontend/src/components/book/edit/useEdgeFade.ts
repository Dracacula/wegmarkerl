import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { TRAY } from '../config/tray';

export interface EdgeCuts {
  start: boolean;
  end: boolean;
}

const NONE: EdgeCuts = { start: false, end: false };
const SLACK_PX = 1;

export type FadeAxis = 'x' | 'y';

export function edgeCuts(el: Partial<Pick<HTMLElement, 'scrollLeft' | 'scrollWidth' | 'clientWidth' | 'scrollTop' | 'scrollHeight' | 'clientHeight'>>, axis: FadeAxis = 'x'): EdgeCuts {
  const [pos, size, view] = axis === 'x' ? [el.scrollLeft ?? 0, el.scrollWidth ?? 0, el.clientWidth ?? 0] : [el.scrollTop ?? 0, el.scrollHeight ?? 0, el.clientHeight ?? 0];
  if (size - view <= SLACK_PX) return NONE;
  return { start: pos > SLACK_PX, end: pos + view < size - SLACK_PX };
}

export function edgeFadeMask({ start, end }: EdgeCuts, px: number, axis: FadeAxis = 'x'): string | undefined {
  if (!start && !end) return undefined;
  const from = start ? `transparent 0, #000 ${px}px` : '#000 0';
  const to = end ? `#000 calc(100% - ${px}px), transparent 100%` : '#000 100%';
  return `linear-gradient(to ${axis === 'x' ? 'right' : 'bottom'}, ${from}, ${to})`;
}

/** A callback ref and the mask style for one scrolling row or column: the edge that has more content beyond it fades out. */
export function useEdgeFade(px: number = TRAY.edgeFadePx, axis: FadeAxis = 'x') {
  const [cuts, setCuts] = useState<EdgeCuts>(NONE);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const last = useRef(NONE);
  const ref = useCallback((el: HTMLElement | null) => setNode(el), []);

  useEffect(() => {
    if (!node) return;
    const measure = () => {
      const next = edgeCuts(node, axis);
      if (next.start === last.current.start && next.end === last.current.end) return;
      last.current = next;
      setCuts(next);
    };
    measure();
    node.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(node);
    Array.from(node.children).forEach((child) => observer?.observe(child));
    return () => {
      node.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [node, axis]);

  const mask = edgeFadeMask(cuts, px, axis);
  const style = useMemo<CSSProperties>(() => ({ maskImage: mask, WebkitMaskImage: mask }), [mask]);
  return { ref, style };
}
