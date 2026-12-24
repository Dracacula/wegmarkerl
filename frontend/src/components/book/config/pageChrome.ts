export const PAGE_CHROME = {
  headerX: 40,
  headerY: 26,
  headerH: 64,
  folioInset: 40,
  folioBottom: 18,
  pencilMarkTop: 6,
  pencilMarkRotationDeg: 3,
  beginsOnBottom: 40,
  beginsOnSize: 16,
  maxStopsListed: 8,
  stopRingSpreadPx: 2,
  maxGalleryImages: 4,
  maxFilmstripImages: 3,
} as const;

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

export const HEADER_BAND = {
  exemptTypes: ['sticker', 'stamp', 'weather', 'divider'],
  minHeightPct: 8,
} as const;
