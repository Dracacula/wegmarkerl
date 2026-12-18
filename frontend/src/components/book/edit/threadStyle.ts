import type { CSSProperties } from 'react';
import { DESIGN } from '../config/design';

/** The stitched outline and brass pin of a selection, shared by the item thread and the frames around typed text. */
const { strokePx, dashPx, gapPx } = DESIGN.thread;
const stitch = (dir: '90deg' | '0deg') => `repeating-linear-gradient(${dir}, var(--book-thread) 0 ${dashPx}px, transparent ${dashPx}px ${dashPx + gapPx}px)`;
export const THREAD_BG = [
  `${stitch('90deg')} top/100% ${strokePx}px no-repeat`,
  `${stitch('90deg')} bottom/100% ${strokePx}px no-repeat`,
  `${stitch('0deg')} left/${strokePx}px 100% no-repeat`,
  `${stitch('0deg')} right/${strokePx}px 100% no-repeat`,
].join(', ');

export const PIN: CSSProperties = {
  position: 'absolute',
  width: DESIGN.pin.sizePx,
  height: DESIGN.pin.sizePx,
  borderRadius: '50%',
  background: 'var(--book-pin)',
  boxShadow: '0 0 0 .5px var(--book-brass-ink), 1px 2px 2px rgb(30 20 0/.45), 3px 5px 4px -2px rgb(30 20 0/.35)',
  pointerEvents: 'auto',
  touchAction: 'none',
};
