import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { REDUCED_FADE_MS } from '../config/motion';

/** Reduced motion: the leaving page stays on top for a moment and fades out over the new one. */
export function FadeLayer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    void el.offsetWidth;
    el.style.opacity = '0';
  }, []);
  return (
    <div
      ref={ref}
      data-testid="book-fade"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10"
      style={{ opacity: 1, transition: `opacity ${REDUCED_FADE_MS}ms linear` }}
    >
      {children}
    </div>
  );
}
