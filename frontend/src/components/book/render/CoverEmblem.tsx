import type { ReactNode } from 'react';

const STROKE = { fill: 'none', stroke: 'currentColor', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

const EMBLEMS: Record<string, ReactNode> = {
  compass: (
    <g fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <circle cx="30" cy="30" r="26" />
      <circle cx="30" cy="30" r="20" strokeDasharray="1.5 3" />
      <path d="M30 6 35 25 54 30 35 35 30 54 25 35 6 30 25 25z" />
      <path d="M30 6 30 54M6 30h48" strokeWidth={0.7} />
      <path d="M30 6 35 25 30 30z" fill="currentColor" />
      <path d="M30 54 25 35 30 30z" fill="currentColor" />
    </g>
  ),
  mountains: (
    <g {...STROKE} strokeWidth={2.8}>
      <path d="M5 47 22 19l8 13 7-11 18 26z" />
      <path d="M17 28l5 4 4-5M33 27l4 3 4-4" strokeWidth={1.8} />
    </g>
  ),
  wave: (
    <g {...STROKE} strokeWidth={2.8}>
      <path d="M6 20c6-8 10-8 16 0s10 8 16 0 10-8 16 0M6 32c6-8 10-8 16 0s10 8 16 0 10-8 16 0M6 44c6-8 10-8 16 0s10 8 16 0 10-8 16 0" />
    </g>
  ),
  plane: (
    <g {...STROKE} strokeWidth={2.8}>
      <path d="M6 29 54 8 40 52 28 35z" />
      <path d="M28 35 54 8" />
    </g>
  ),
};

/** Line emblem in the current colour; `none` and unknown names draw nothing. */
export function CoverEmblem({ name, size }: { name: string; size: number }) {
  const glyph = EMBLEMS[name];
  if (!glyph) return null;
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden="true" data-emblem={name} style={{ display: 'block' }}>
      {glyph}
    </svg>
  );
}
