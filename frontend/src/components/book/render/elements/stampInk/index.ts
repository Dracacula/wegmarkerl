import type { ComponentType } from 'react';
import type { StampDesignId } from '../../../config/stampDesigns';
import { DiamondInk } from './DiamondInk';
import { OvalInk } from './OvalInk';
import { RectangleInk } from './RectangleInk';
import { RoundInk } from './RoundInk';
import { VisaInk } from './VisaInk';
import { WaxSealInk } from './WaxSealInk';
import type { InkProps } from './types';

export { NO_DATE_LABEL } from './types';

export const STAMP_INK: Record<StampDesignId, ComponentType<InkProps>> = {
  visa: VisaInk,
  round: RoundInk,
  rectangle: RectangleInk,
  oval: OvalInk,
  diamond: DiamondInk,
  'wax-seal': WaxSealInk,
};
