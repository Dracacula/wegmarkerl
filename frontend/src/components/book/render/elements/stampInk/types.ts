import type { StampSilhouette } from '../../../config/stampSilhouettes';

export interface InkProps {
  sil: StampSilhouette;
  ink: string;
  uid: string;
  name: string;
  code: string;
  dateLabel: string;
  tripLabel: string;
  className?: string;
}

export const NO_DATE_LABEL = 'ENTRY';

export const INK_FONT = 'ui-monospace, SFMono-Regular, monospace';
