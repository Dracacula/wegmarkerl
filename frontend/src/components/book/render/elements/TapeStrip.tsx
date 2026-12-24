import type { CSSProperties } from 'react';
import { TAPE } from '../../config/elementStyles';

const TAPE_EDGE =
  'polygon(0 0,3% 22%,0 42%,3% 62%,0 82%,2% 100%,98% 100%,100% 80%,97% 60%,100% 40%,97% 20%,100% 0)';

export function TapeStrip({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute ${className ?? ''}`}
      style={{
        top: `calc(${TAPE.insetJu} * var(--ju))`,
        backgroundColor: 'var(--book-tape)',
        clipPath: TAPE_EDGE,
        boxShadow: '0 1px 1px rgb(0 0 0 / 0.08)',
        ...style,
      }}
    />
  );
}
