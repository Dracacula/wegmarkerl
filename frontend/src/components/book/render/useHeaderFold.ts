import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { HEADER_FOLD } from '../config/headerFold';
import { foldHeader, type FoldStep } from '../domain/headerFold';

const NONE: ReadonlySet<string> = new Set();

interface State {
  folded: ReadonlySet<string>;
  /** Every item shows its label so its natural width can be read. */
  measuring: boolean;
}

/**
 * Which of the group's items show only their icon, decided by the room between the centred switch and the group.
 * The group is measured with every label showing, before the browser paints, so the labels never flash.
 */
export function useHeaderFold(group: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>, signature: string) {
  const [state, setState] = useState<State>({ folded: NONE, measuring: true });

  const remeasure = useCallback(() => setState((current) => (current.measuring ? current : { ...current, measuring: true })), []);

  useLayoutEffect(() => {
    if (!state.measuring) return;
    setState({ folded: measureFold(group.current, anchor.current), measuring: false });
  }, [state.measuring, group, anchor]);

  const measuredFor = useRef(signature);
  useLayoutEffect(() => {
    if (measuredFor.current === signature) return;
    measuredFor.current = signature;
    remeasure();
  }, [signature, remeasure]);

  useLayoutEffect(() => {
    const el = group.current;
    const host = el?.closest('header') ?? el?.parentElement;
    if (!host) return;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(remeasure);
    observer?.observe(host);
    void document.fonts?.ready.then(remeasure);
    return () => observer?.disconnect();
  }, [group, remeasure]);

  return { isFolded: (id: string) => !state.measuring && state.folded.has(id) };
}

function measureFold(group: HTMLElement | null, anchor: HTMLElement | null): ReadonlySet<string> {
  const parent = group?.parentElement;
  if (!group || !parent || !anchor) return NONE;
  const own = group.getBoundingClientRect();
  const row = parent.getBoundingClientRect();
  const switchBox = anchor.getBoundingClientRect();
  if (own.width === 0 || row.width === 0 || switchBox.width === 0) return NONE;

  const steps = HEADER_FOLD.order.flatMap<FoldStep>((id) => {
    const item = group.querySelector<HTMLElement>(`[data-fold-item="${id}"]`);
    return item ? [{ id, saves: item.getBoundingClientRect().width - HEADER_FOLD.iconPx[id] }] : [];
  });
  return new Set(
    foldHeader({
      available: row.right - switchBox.right - (row.width - own.width),
      natural: own.width,
      steps,
      clearance: HEADER_FOLD.clearancePx,
    })
  );
}
