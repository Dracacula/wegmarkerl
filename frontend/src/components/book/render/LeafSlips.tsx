import type { ReactNode } from 'react';
import { BOOK_LAYERS, BOOK_SCALE_VAR, PAGE_FLAG, SLIPS } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { LeafSide } from '../domain/markerGeometry';

function FlagBand({ side, flag, slip }: { side: LeafSide; flag: ReactNode; slip?: ReactNode }) {
  const flagBox = (
    <div key="flag" className="min-w-0" style={{ [side === 'left' ? 'marginRight' : 'marginLeft']: 'auto' }}>
      {flag}
    </div>
  );
  const slipBox = slip && (
    <div key="slip" data-testid={`book-slip-${side}`} data-align={side === 'left' ? 'end' : 'start'} className="flex flex-none items-end gap-2" style={{ transformOrigin: `${side === 'left' ? 'right' : 'left'} bottom`, transform: `rotate(${SLIPS.tilt[side]}deg)` }}>
      {slip}
    </div>
  );
  return (
    <div
      data-testid={`book-band-${side}`}
      className="absolute flex items-end"
      style={{
        zIndex: BOOK_LAYERS.flags,
        bottom: `calc(100% - ${PAGE_FLAG.overlap}px)`,
        [side]: PAGE_FLAG.inset,
        width: `calc(${PAGE_W - 2 * PAGE_FLAG.inset}px * var(${BOOK_SCALE_VAR}, 1))`,
        columnGap: PAGE_FLAG.slipGap,
        transformOrigin: `${side} bottom`,
        transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
      }}
    >
      {side === 'left' ? [flagBox, slipBox] : [slipBox, flagBox]}
    </div>
  );
}

function SlipSlot({ side, design, spread, children }: { side: LeafSide; design: boolean; spread: boolean; children: ReactNode }) {
  const align = design && spread && side === 'left' ? 'end' : 'start';
  const inset = design ? SLIPS.inset.design : spread ? SLIPS.inset.read[side] : SLIPS.inset.read.left;
  return (
    <div
      data-testid={`book-slip-${side}`}
      data-align={align}
      className="absolute z-[2] flex items-end gap-2"
      style={{
        bottom: `calc(100% - ${SLIPS.tuck}px)`,
        [align === 'end' ? 'right' : 'left']: inset,
        maxWidth: `calc(${PAGE_W - inset - PAGE_FLAG.inset}px * var(${BOOK_SCALE_VAR}, 1))`,
        transformOrigin: `${align === 'end' ? 'right' : 'left'} bottom`,
        transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1))) rotate(${SLIPS.tilt[side]}deg)`,
      }}
    >
      {children}
    </div>
  );
}

interface LeafSlipsProps {
  side: LeafSide;
  flag?: ReactNode;
  slip?: ReactNode;
  design: boolean;
  spread: boolean;
}

export function LeafSlips({ side, flag, slip, design, spread }: LeafSlipsProps) {
  if (flag) return <FlagBand side={side} flag={flag} slip={slip} />;
  if (!slip) return null;
  return (
    <SlipSlot side={side} design={design} spread={spread}>
      {slip}
    </SlipSlot>
  );
}
