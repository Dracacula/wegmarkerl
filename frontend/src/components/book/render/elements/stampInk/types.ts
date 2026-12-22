import type { StampSilhouette } from '../../../config/stampSilhouettes';

export interface InkProps {
  sil: StampSilhouette;
  ink: string;
  /** Makes the ids inside the SVG unique. */
  uid: string;
  name: string;
  code: string;
  dateLabel: string;
  tripLabel: string;
  className?: string;
}

/** What `dateLabel` says when the trip has no date; the visa box then leaves its date cell empty. */
export const NO_DATE_LABEL = 'ENTRY';

export const INK_FONT = 'ui-monospace, SFMono-Regular, monospace';
