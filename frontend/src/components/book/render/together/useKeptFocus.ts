import { useLayoutEffect, useRef, type FocusEvent } from 'react';

/** Keeps the keyboard in the panel when the control it was on is replaced; `aim` moves it to the control with that `data-focus`. */
export function useKeptFocus(busy: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const aimed = useRef<string | null>(null);
  const last = useRef<string | null>(null);

  useLayoutEffect(() => {
    const host = root.current;
    if (busy || !host) return;
    const find = (key: string | null) => (key ? host.querySelector<HTMLElement>(`[data-focus="${key}"]:not(:disabled)`) : null);
    if (aimed.current) {
      const target = find(aimed.current);
      if (!target) return;
      aimed.current = null;
      target.focus();
      return;
    }
    const active = document.activeElement;
    // A focus trap moves the focus to its container, which contains the panel.
    if (last.current && (active === document.body || (active !== host && active?.contains(host)))) (find(last.current) ?? host).focus();
  });

  return {
    root,
    aim: (key: string) => {
      aimed.current = key;
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      last.current = event.target.dataset.focus ?? null;
    },
  };
}
