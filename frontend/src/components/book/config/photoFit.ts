import { COVER_FACE } from './frontMatter';
import { PAGE_MARGIN_PCT, PAGE_RATIO, PAGE_W } from './stage';

const TEXT_W = 100 - 2 * PAGE_MARGIN_PCT;

export const FIT_SHAPES = [
  { id: 'portrait', ratio: 3 / 4 },
  { id: 'landscape', ratio: 4 / 3 },
  { id: 'square', ratio: 1 },
] as const;

/** Page columns, so photos of these sizes line up next to each other. */
export const FIT_SIZES = [
  { id: 'small', share: 1 / 3 },
  { id: 'medium', share: 1 / 2 },
  { id: 'large', share: 1 },
] as const;

/** Marks a gallery tile with its photo, so the fit step can take the tile's shape from the page. */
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
  /** Share of the frame one arrow press moves the photo, alone and with Shift. */
  nudge: 0.02,
  nudgeLarge: 0.1,
  maxPerGallery: 60,
  textWidthPct: TEXT_W,
  pageRatio: PAGE_RATIO,
  /** Longest edge of the `page` version of a photo, the one a page shows (backend `PhotoRenditions`). */
  pageImagePx: 1280,
  /** Source pixels a photo over the full text width needs across: the width it has on the largest desktop book. */
  sharpTextWidthPx: 600,
  /** Box match for a preset: page percent for the width, share for the ratio. */
  sizeTolerance: 0.75,
  ratioTolerance: 0.02,
  tileFallbackRatio: 4 / 3,
  stagePaddingPx: 56,
  /** The cover window: its share of the step's width there, and its width as page percent. */
  coverWindowShare: 0.7,
  coverWindowPct: (COVER_FACE.windowW / PAGE_W) * 100,
  cutOffOpacity: 0.3,
} as const;
