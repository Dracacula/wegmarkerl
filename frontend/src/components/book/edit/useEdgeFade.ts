import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { TRAY } from '../config/tray';

export interface EdgeCuts {
  start: boolean;
  end: boolean;
}

const NONE: EdgeCuts = { start: false, end: false };
const SLACK_PX = 1;

export function edgeCuts({ scrollLeft, scrollWidth, clientWidth }: Pick<HTMLElement, 'scrollLeft' | 'scrollWidth' | 'clientWidth'>): EdgeCuts {
  if (scrollWidth - clientWidth <= SLACK_PX) return NONE;
  return { start: scrollLeft > SLACK_PX, end: scrollLeft + clientWidth < scrollWidth - SLACK_PX };
}

export function edgeFadeMask({ start, end }: EdgeCuts, px: number): string | undefined {
  if (!start && !end) return undefined;
  const from = start ? `transparent 0, #000 ${px}px` : '#000 0';
  const to = end ? `#000 calc(100% - ${px}px), transparent 100%` : '#000 100%';
  return `linear-gradient(to right, ${from}, ${to})`;
}

/** A callback ref and the mask style for one sideways scrolling row: the edge that has more content beyond it fades out. */
export function useEdgeFade(px: number = TRAY.edgeFadePx) {
  const [cuts, setCuts] = useState<EdgeCuts>(NONE);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const last = useRef(NONE);
  const ref = useCallback((el: HTMLElement | null) => setNode(el), []);

  useEffect(() => {
    if (!node) return;
    const measure = () => {
      const next = edgeCuts(node);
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
  }, [node]);

  const mask = edgeFadeMask(cuts, px);
  const style = useMemo<CSSProperties>(() => ({ maskImage: mask, WebkitMaskImage: mask }), [mask]);
  return { ref, style };
}
