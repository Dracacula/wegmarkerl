import { RIBBON } from '../config/shell';

/** Horizontal extent of the phone ribbon's tap target, in px from the page's left edge. */
export function phoneRibbonHit(pageWidth: number): { left: number; right: number } {
  const centre = pageWidth * RIBBON.phone.x;
  return { left: centre - RIBBON.phone.hit / 2, right: centre + RIBBON.phone.hit / 2 };
}
