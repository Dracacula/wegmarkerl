import { useId } from 'react';
import { resolveArchivalInk, type ArchivalInkId } from '../../config/palettes';
import type { StampDesignId } from '../../config/stampDesigns';
import { STAMP_SILHOUETTES } from '../../config/stampSilhouettes';
import { STAMP_INK } from './stampInk';
import { STAMP_NAME_MAX } from './StampShapes';

export { NO_DATE_LABEL } from './stampInk';

export interface StampGraphicProps {
  countryCode: string;
  countryName: string;
  dateLabel: string;
  stampStyle: StampDesignId;
  inkColor: ArchivalInkId;
  isDarkPaper: boolean;
  /** The trip's name, printed on the visa box. */
  tripLabel?: string;
  className?: string;
}

export function StampStyleSvg({
  countryCode,
  countryName,
  dateLabel,
  stampStyle,
  inkColor,
  isDarkPaper,
  tripLabel = '',
  className,
}: StampGraphicProps) {
  const uid = useId().replace(/:/g, '');
  const Ink = STAMP_INK[stampStyle];
  return (
    <Ink
      sil={STAMP_SILHOUETTES[stampStyle]}
      ink={resolveArchivalInk(inkColor, isDarkPaper).resolvedColor}
      uid={uid}
      name={countryName.toUpperCase().slice(0, STAMP_NAME_MAX)}
      code={countryCode.toUpperCase()}
      dateLabel={dateLabel}
      tripLabel={tripLabel}
      className={className}
    />
  );
}
