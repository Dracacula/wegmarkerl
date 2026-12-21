import type { CSSProperties } from 'react';
import { dividerStyleOf, EDGE_BAND } from '../config/chapterTabs';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';

interface Props {
  colour: string;
  divider: string;
  /** The page's outer (fore) edge. */
  side: 'left' | 'right';
}

const BAND_LOOK: Record<'solid' | 'double' | 'dashed', (colour: string, side: Props['side']) => CSSProperties> = {
  solid: (colour) => ({ background: colour }),
  double: (colour) => ({ borderLeft: `${EDGE_BAND.rule}px solid ${colour}`, borderRight: `${EDGE_BAND.rule}px solid ${colour}` }),
  dashed: (colour, side) => ({ [side === 'right' ? 'borderRight' : 'borderLeft']: `${EDGE_BAND.dash}px dashed ${colour}` }),
};

/** The divider's band along the outer edge of a chapter's opener page. */
export function ChapterEdgeBand({ colour, divider, side }: Props) {
  const token = CHAPTER_COLOUR_TOKENS[colour];
  return (
    <span
      aria-hidden="true"
      data-testid="chapter-edge-band"
      data-divider={divider}
      className="pointer-events-none absolute bottom-0 top-0 z-[1]"
      style={{ width: EDGE_BAND.width, [side]: 0, ...BAND_LOOK[dividerStyleOf(divider).band](token, side) }}
    />
  );
}
