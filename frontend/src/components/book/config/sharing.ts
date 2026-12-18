export const SHARE_LINKS = {
  copiedMs: 2000,
  labelMaxChars: 200,
  /** The list scrolls inside the popover from this many links on. */
  scrollFrom: 5,
  expiryEndOfDay: 'T23:59:59Z',
} as const;

export const SHARE_SURFACE = {
  popoverWidth: 360,
  /** Gap kept between the top of a page and a popover that opens in design mode, so the page flags stay clickable. */
  designPageGap: 10,
  openFromHeaderGap: 6,
} as const;

export const OPT_IN = { pillH: 40, buttonH: 32, cardButtonH: 44, gapBelowHeader: 8 } as const;

export const shareLinksKey = (tripId: string) => ['journal-shares', tripId] as const;
