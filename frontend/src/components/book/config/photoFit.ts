import { COVER_FACE } from './frontMatter';
import { PAGE_MARGIN_PCT, PAGE_RATIO, PAGE_W } from './stage';

const TEXT_W = 100 - 2 * PAGE_MARGIN_PCT;

export const FIT_SHAPES = [
  { id: 'portrait', ratio: 3 / 4 },
  { id: 'landscape', ratio: 4 / 3 },
  { id: 'square', ratio: 1 },
] as const;

export const FIT_SIZES = [
  { id: 'small', share: 1 / 3 },
  { id: 'medium', share: 1 / 2 },
  { id: 'large', share: 1 },
] as const;

export const FIT_TILE_ATTR = 'data-fit-tile';

export type FitShape = (typeof FIT_SHAPES)[number]['id'];
export type FitSize = (typeof FIT_SIZES)[number]['id'];

export const PHOTO_FIT = {
  minZoom: 1,
  maxZoom: 3,
  sliderStep: 0.01,
  buttonStep: 0.25,
  keyStep: 0.1,
  wheelRate: 0.0015,
  nudge: 0.02,
  nudgeLarge: 0.1,
  maxPerGallery: 60,
  textWidthPct: TEXT_W,
  pageRatio: PAGE_RATIO,
  /** Must equal the long edge of the backend `PhotoRenditions` `page` version. */
  pageImagePx: 1280,
  sharpTextWidthPx: 600,
  sizeTolerance: 0.75,
  ratioTolerance: 0.02,
  tileFallbackRatio: 4 / 3,
  stagePaddingPx: 56,
  coverWindowShare: 0.7,
  coverWindowPct: (COVER_FACE.windowW / PAGE_W) * 100,
  cutOffOpacity: 0.3,
} as const;
