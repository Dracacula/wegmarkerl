import type { LeafSide } from '../domain/markerGeometry';

export function stackShadow(side: LeafSide, steps: number): string {
  const sign = side === 'left' ? -1 : 1;
  return Array.from({ length: steps }, (_, i) => {
    const k = i + 1;
    const colour = k % 2 === 1 ? 'var(--book-paper-edge)' : 'var(--book-deck)';
    return `${sign * k}px ${Math.floor(k / 2)}px 0 ${colour}`;
  }).join(', ');
}
