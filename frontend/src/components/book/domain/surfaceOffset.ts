import { SHARE_SURFACE } from '../config/sharing';

interface Input {
  design: boolean;
  triggerBottom: number;
  /** Top edge of the page the surface would cover, or null when none is on screen. */
  pageTop: number | null;
}

/** In design mode the page flags hang between the header and the page top: the surface starts below them. */
export function surfaceOffset({ design, triggerBottom, pageTop }: Input): number {
  if (!design || pageTop === null) return SHARE_SURFACE.openFromHeaderGap;
  return Math.max(SHARE_SURFACE.openFromHeaderGap, Math.round(pageTop + SHARE_SURFACE.designPageGap - triggerBottom));
}
