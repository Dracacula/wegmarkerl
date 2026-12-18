import type { JournalElementType } from '../domain/chapterTypes';

export const SNAP_THRESHOLD_PCT = 1;
export const ROTATION_SNAP_THRESHOLD_DEG = 3;
export const ROTATION_SNAP_ANGLES = [0, 15, -15, 90, -90] as const;

export interface ElementSizeBounds {
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
}

export const DEFAULT_SIZE_BOUNDS: ElementSizeBounds = { minW: 6, minH: 4, maxW: 96, maxH: 92 };

export const ELEMENT_SIZE_BOUNDS: Record<JournalElementType, ElementSizeBounds> = {
  map: { minW: 24, minH: 18, maxW: 96, maxH: 88 },
  stamp: { minW: 12, minH: 8, maxW: 60, maxH: 45 },
  stops: { minW: 22, minH: 12, maxW: 94, maxH: 88 },
  gallery: { minW: 20, minH: 12, maxW: 94, maxH: 88 },
  photo: { minW: 14, minH: 12, maxW: 92, maxH: 88 },
  note: { minW: 20, minH: 10, maxW: 94, maxH: 88 },
  sticker: { minW: 6, minH: 4, maxW: 70, maxH: 70 },
  stats: { minW: 36, minH: 16, maxW: 94, maxH: 60 },
  quote: { minW: 30, minH: 14, maxW: 94, maxH: 70 },
  ticket: { minW: 40, minH: 16, maxW: 94, maxH: 48 },
  weather: { minW: 24, minH: 14, maxW: 76, maxH: 48 },
  checklist: { minW: 24, minH: 14, maxW: 94, maxH: 76 },
  'location-pin': { minW: 24, minH: 8, maxW: 92, maxH: 30 },
  divider: { minW: 24, minH: 5, maxW: 96, maxH: 20 },
  'photo-strip': { minW: 14, minH: 24, maxW: 60, maxH: 88 },
};

/** Types whose corner resize keeps the aspect ratio. */
export const PROPORTIONAL_CORNER_TYPES: ReadonlySet<JournalElementType> = new Set([
  'photo',
  'sticker',
  'stamp',
  'map',
  'note',
]);

/** Note type metrics: font size in legacy cqw units, line height factor, and the lowest edge a growing note may reach (page %). */
export const NOTE_METRICS = {
  baseFontCqw: 2.65,
  lineHeight: 1.65,
  bottomMarginPct: 94,
} as const;
