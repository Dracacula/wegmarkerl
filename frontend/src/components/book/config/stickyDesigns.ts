import type { CSSProperties } from 'react';
import type { StickyDesign } from '../domain/chapterTypes';

/** The shared shape of a sticky. Lengths are in note units, so a small picture is the same drawing. */
export const STICKY_SHAPE = {
  pad: { x: 8, y: 9 },
  band: { top: 5, bottom: 3, gap: 6, inkPct: 12 },
  lineHeight: 1.25,
  hintOpacity: 0.7,
  shadow: 'drop-shadow(0 1px 1px rgb(40 30 10/.2)) drop-shadow(0 6px 5px rgb(40 30 10/.26))',
  /** A design picture: the note's side and unit, and the larger unit its ornament is drawn in so the six stay apart. */
  picture: { side: 30, unit: 0.25, detail: 0.45 },
} as const;

/** One note unit times `n`. */
export type StickyLength = (n: number) => string;

export interface StickyDesignSpec {
  id: StickyDesign;
  labelKey: string;
  /** The paper's outline. */
  clip?(d: StickyLength): string;
  /** Top padding an ornament needs: of a bare paper, and of the header band. */
  headroom?: { bare: number; band: number };
  /** Lines under the text, one per line of writing. */
  ruled?(ink: string): string;
  /** The one thing laid on the paper. */
  ornament?(d: StickyLength, look: { paper: string; ink: string }): CSSProperties;
}

const mix = (paper: string, ink: string, pct: number): string => `color-mix(in srgb, ${paper}, ${ink} ${pct}%)`;
export const stickyBandFill = (paper: string, ink: string): string => mix(paper, ink, STICKY_SHAPE.band.inkPct);

const FOLD = 18;
const FOLD_INK_PCT = 24;
const RULE_INK_PCT = 24;
/** The torn top edge: across in percent of the width, down in note units. */
const TEAR: readonly [number, number][] = [[0, 4.8], [5, 1.2], [11, 4.2], [18, 0.6], [25, 3.6], [33, 1.2], [41, 4.2], [50, 0.6], [58, 3.6], [66, 1.2], [74, 4.2], [82, 0.6], [90, 3.6], [96, 1.2], [100, 4.2]];

const centred = (top: string): CSSProperties => ({ left: '50%', top, translate: '-50% 0' });

const spec = (id: StickyDesign, extra: Omit<StickyDesignSpec, 'id' | 'labelKey'> = {}): StickyDesignSpec => ({ id, labelKey: `book.stickyDesigns.${id}`, ...extra });

export const STICKY_DESIGNS: readonly StickyDesignSpec[] = [
  spec('plain'),
  spec('taped', {
    ornament: (d) => ({ ...centred(d(-6)), width: d(44), height: d(13), rotate: '-3deg', background: 'var(--book-tape)' }),
  }),
  spec('lined', {
    ruled: (ink) => `repeating-linear-gradient(transparent 0 calc(${STICKY_SHAPE.lineHeight}em - 1px), color-mix(in srgb, ${ink} ${RULE_INK_PCT}%, transparent) 0 ${STICKY_SHAPE.lineHeight}em)`,
  }),
  spec('folded', {
    clip: (d) => `polygon(0 0, 100% 0, 100% calc(100% - ${d(FOLD)}), calc(100% - ${d(FOLD)}) 100%, 0 100%)`,
    ornament: (d, { paper, ink }) => ({ right: 0, bottom: 0, width: d(FOLD), height: d(FOLD), background: `linear-gradient(135deg, ${mix(paper, ink, FOLD_INK_PCT)} 50%, transparent 50%)` }),
  }),
  spec('pinned', {
    headroom: { bare: 20, band: 17 },
    ornament: (d) => ({ ...centred(d(4)), width: d(11), height: d(11), borderRadius: '50%', background: 'var(--book-pin)', boxShadow: `0 ${d(2)} ${d(2)} rgb(40 30 10/.35)` }),
  }),
  spec('torn', {
    clip: (d) => `polygon(${TEAR.map(([x, y]) => `${x}% ${d(y)}`).join(', ')}, 100% 100%, 0 100%)`,
  }),
];

export const stickyDesignSpec = (id: StickyDesign | undefined): StickyDesignSpec => STICKY_DESIGNS.find((s) => s.id === id) ?? STICKY_DESIGNS[0];
