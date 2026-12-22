import type { CSSProperties } from 'react';
import { MARKER_FADE_MS, MARKER_STYLE } from '../config/markers';
import { RIBBON_STYLE } from '../config/shell';

/** The brass band itself. The shadow sits on a wrapper: the clip would cut it off. */
export function RibbonBand({ style, clip = true }: { style: CSSProperties; clip?: boolean }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute block" style={{ ...style, filter: RIBBON_STYLE.shadow }}>
      <span className="absolute inset-0" style={{ background: 'var(--book-ribbon)', clipPath: clip ? RIBBON_STYLE.clip : undefined }} />
    </span>
  );
}

export function RibbonFrame() {
  return <span aria-hidden="true" data-testid="ribbon-frame" className="pointer-events-none absolute" style={{ inset: -3, border: MARKER_STYLE.frame, borderRadius: 3 }} />;
}

/** Shown on hover and keyboard focus of the `group` it sits in. */
export function RibbonTip({ text, style }: { text: string; style: CSSProperties }) {
  return (
    <span
      role="tooltip"
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 hidden w-max whitespace-nowrap rounded-[var(--radius-control)] bg-[var(--book-pop)] px-2 py-1.5 text-[var(--book-ink)] shadow-[var(--book-shadow-pop)] group-hover:block"
      style={{ font: RIBBON_STYLE.tipFont, ...style }}
    >
      {text}
    </span>
  );
}

/** Ribbons hide while a page turns, and fade back with the markers, also when they arrive with a page. */
export const ribbonFade = (turning: boolean): { className: string; style: CSSProperties } => ({
  className: `transition-opacity motion-reduce:transition-none starting:opacity-0 ${turning ? 'opacity-0' : 'opacity-100'}`,
  style: { transitionDuration: `${MARKER_FADE_MS}ms` },
});
