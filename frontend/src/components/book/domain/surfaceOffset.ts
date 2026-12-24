import { SHARE_SURFACE } from '../config/sharing';

interface Input {
  design: boolean;
  triggerBottom: number;
  pageTop: number | null;
}

export function surfaceOffset({ design, triggerBottom, pageTop }: Input): number {
  if (!design || pageTop === null) return SHARE_SURFACE.openFromHeaderGap;
  return Math.max(SHARE_SURFACE.openFromHeaderGap, Math.round(pageTop + SHARE_SURFACE.designPageGap - triggerBottom));
}
