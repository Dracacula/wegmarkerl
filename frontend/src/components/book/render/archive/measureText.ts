import type { CSSProperties } from 'react';

interface TextRun {
  text: string;
  style: CSSProperties;
}

/** The size text takes when laid out for real, in the units its styles are given in. */
export function measureText(runs: readonly TextRun[], box: CSSProperties): { width: number; height: number } {
  const root = document.createElement('div');
  Object.assign(root.style, { position: 'absolute', left: '-9999px', top: '0', visibility: 'hidden' }, cssText(box));
  for (const run of runs) {
    const span = document.createElement('span');
    Object.assign(span.style, cssText(run.style));
    span.textContent = run.text;
    root.append(span);
  }
  document.body.append(root);
  const size = { width: root.offsetWidth, height: root.offsetHeight };
  root.remove();
  return size;
}

const UNITLESS = new Set(['fontWeight', 'lineHeight']);
const cssText = (style: CSSProperties) =>
  Object.fromEntries(Object.entries(style).map(([key, value]) => [key, typeof value === 'number' && !UNITLESS.has(key) ? `${value}px` : String(value)]));
