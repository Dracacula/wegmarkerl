import type { CSSProperties } from 'react';
import { PLATE_NAME_FONT } from '../../config/bookplateDesigns';

/** A hand-written line of the plate, cut after `lines` lines. */
export const handLine = (size: number, lines: number, lineHeight: number | string = 1.2): CSSProperties => ({
  fontFamily: PLATE_NAME_FONT,
  fontSize: size,
  lineHeight,
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});
