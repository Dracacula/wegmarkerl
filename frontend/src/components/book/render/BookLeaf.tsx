import type { ReactNode } from 'react';
import { BOOK_FRAME_STYLE, LEAF_RADIUS } from '../config/shell';
import type { LeafSide } from '../domain/markerGeometry';
import { stackShadow } from './leafStack';

interface BookLeafProps {
  side: LeafSide;
  stack: number;
  shaded: boolean;
  slips: ReactNode;
  curls: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
}

const SHADE = { left: BOOK_FRAME_STYLE.leftShade, right: BOOK_FRAME_STYLE.rightShade } as const;

export function BookLeaf({ side, stack, shaded, slips, curls, overlay, children }: BookLeafProps) {
  return (
    <div data-testid={`book-leaf-${side}`} className="relative" style={{ borderRadius: LEAF_RADIUS[side], boxShadow: stackShadow(side, stack) }}>
      {slips}
      {children}
      {shaded && <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: SHADE[side] }} />}
      {curls}
      {overlay}
    </div>
  );
}
