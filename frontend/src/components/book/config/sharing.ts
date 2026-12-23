import { SHARE_EXPIRY_END_OF_DAY, SHARE_LINK_LABEL_MAX_CHARS } from '@/lib/shareLimits';

export const SHARE_LINKS = {
  copiedMs: 2000,
  labelMaxChars: SHARE_LINK_LABEL_MAX_CHARS,
  scrollFrom: 5,
  expiryEndOfDay: SHARE_EXPIRY_END_OF_DAY,
} as const;

export const SHARE_SURFACE = {
  popoverWidth: 360,
  designPageGap: 10,
  openFromHeaderGap: 6,
} as const;

export const OPT_IN = { pillH: 40, buttonH: 32, cardButtonH: 44, gapBelowHeader: 8 } as const;

export const shareLinksKey = (tripId: string) => ['journal-shares', tripId] as const;
