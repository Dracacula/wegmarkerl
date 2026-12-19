/** Compass needle of the turn arrow; the filled half points in the turn direction. */
export function NeedleIcon({ direction, size }: { direction: 'prev' | 'next'; size: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" width={size} height={size} style={direction === 'prev' ? { transform: 'scaleX(-1)' } : undefined}>
      <g stroke="currentColor" fill="none" strokeLinecap="round">
        <circle cx="20" cy="20" r="15.5" strokeWidth=".75" opacity=".45" />
        <path d="M20 6.5v3M20 30.5v3M6.5 20h2M31.5 20h2" strokeWidth="1" opacity=".6" />
        <path d="M30 20 20 16 10 20l10 4z" strokeWidth="1.25" strokeLinejoin="round" />
      </g>
      <path d="M30 20 20 16v8z" fill="currentColor" />
      <circle cx="20" cy="20" r="1.3" fill="var(--needle-hub, var(--book-pop))" />
    </svg>
  );
}
