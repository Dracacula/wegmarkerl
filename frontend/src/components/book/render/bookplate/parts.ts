import type { CSSProperties } from 'react';
import { PLATE_NAME_FONT } from '../../config/bookplateDesigns';
import { lineClamp } from '../lineClamp';

export const handLine = (size: number, lines: number, lineHeight: number | string = 1.2): CSSProperties => ({
  fontFamily: PLATE_NAME_FONT,
  fontSize: size,
  lineHeight,
  ...lineClamp(lines),
  overflowWrap: 'anywhere',
});
