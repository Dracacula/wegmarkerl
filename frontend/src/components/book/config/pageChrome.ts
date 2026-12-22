/** Page chrome positions in stage px (sheet e of the design). */
export const PAGE_CHROME = {
  headerX: 40,
  headerY: 26,
  headerH: 64,
  folioInset: 40,
  folioBottom: 18,
  pencilMarkTop: 6,
  pencilMarkRotationDeg: 3,
  /** The share opener's "begins on" line: distance from the page bottom and type size. */
  beginsOnBottom: 40,
  beginsOnSize: 16,
  /** Stops listed on one stops element before the overflow line. */
  maxStopsListed: 8,
  /** Spread of the ring around a stop marker, in px: the list is inset by it so the ring is never clipped. */
  stopRingSpreadPx: 2,
  maxGalleryImages: 4,
  maxFilmstripImages: 3,
} as const;

/** Opener title block, in stage px: two title lines, the dates and the countries fit the header box (title slot down to the map slot). */
export const OPENER_TITLE = {
  size: 46,
  lines: 2,
  lineHeight: 1.04,
  datesGap: 4,
  datesSize: 14,
  datesLine: 16,
  countriesSize: 15,
  countriesLine: 17,
} as const;

/** Pages without a layout (migrated scrapbook pages) keep the header band clear: content blocks start below it, small ornaments and the weather beside the header may sit in it. */
export const HEADER_BAND = {
  exemptTypes: ['sticker', 'stamp', 'weather', 'divider'],
  /** A block squeezed under the band keeps at least this share of the page height, otherwise it is moved down whole. */
  minHeightPct: 8,
} as const;
