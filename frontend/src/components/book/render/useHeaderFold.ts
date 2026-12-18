import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { HEADER_FOLD } from '../config/headerFold';
import { foldHeader, type FoldStep } from '../domain/headerFold';

const NONE: ReadonlySet<string> = new Set();

type Phase = 'full' | 'icons' | null;

interface State {
  phase: Phase;
  folded: ReadonlySet<string>;
}

interface Natural {
  width: number;
  available: number;
  full: Map<string, number>;
}

function itemWidths(group: HTMLElement): Map<string, number> {
  const widths = new Map<string, number>();
  for (const id of HEADER_FOLD.order) {
    const item = group.querySelector<HTMLElement>(`[data-fold-item="${id}"]`);
    if (item) widths.set(id, item.getBoundingClientRect().width);
  }
  return widths;
}

function measureNatural(group: HTMLElement | null, anchor: HTMLElement | null): Natural | null {
  const parent = group?.parentElement;
  if (!group || !parent || !anchor) return null;
  const own = group.getBoundingClientRect();
  const row = parent.getBoundingClientRect();
  const switchBox = anchor.getBoundingClientRect();
  if (own.width === 0 || row.width === 0 || switchBox.width === 0) return null;
  return { width: own.width, available: row.right - switchBox.right - (row.width - own.width), full: itemWidths(group) };
}

// Both passes run in layout effects: a pass that only measures must never be painted.
export function useHeaderFold(group: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>, signature: string) {
  const [state, setState] = useState<State>({ phase: 'full', folded: NONE });
  const natural = useRef<Natural | null>(null);

  const request = useCallback(() => setState((current) => (current.phase ? current : { ...current, phase: 'full' })), []);

  useLayoutEffect(() => {
    if (state.phase === 'full') {
      natural.current = measureNatural(group.current, anchor.current);
      setState(natural.current ? { phase: 'icons', folded: NONE } : { phase: null, folded: NONE });
    } else if (state.phase === 'icons' && natural.current && group.current) {
      const { width, available, full } = natural.current;
      const icons = itemWidths(group.current);
      const steps = HEADER_FOLD.order.flatMap<FoldStep>((id) => (full.has(id) && icons.has(id) ? [{ id, saves: full.get(id)! - icons.get(id)! }] : []));
      setState({ phase: null, folded: new Set(foldHeader({ available, natural: width, steps, clearance: HEADER_FOLD.clearancePx })) });
    }
  }, [state.phase, group, anchor]);

  const measuredFor = useRef(signature);
  useLayoutEffect(() => {
    if (measuredFor.current === signature) return;
    measuredFor.current = signature;
    request();
  }, [signature, request]);

  useLayoutEffect(() => {
    const el = group.current;
    const host = el?.closest('header') ?? el?.parentElement;
    if (!host) return;
    const remeasure = () => flushSync(request);
    let width: number | null = null;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver((entries) => {
            const next = entries[0]?.contentRect.width ?? null;
            if (width !== null && next !== width) remeasure();
            width = next;
          });
    observer?.observe(host);

    let cancelled = false;
    if (document.fonts?.status === 'loading') {
      void document.fonts.ready.then(() => {
        if (!cancelled) remeasure();
      });
    }
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [group, request]);

  return { isFolded: (id: string) => (state.phase === 'full' ? false : state.phase === 'icons' ? true : state.folded.has(id)) };
}
