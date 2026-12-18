import { HEADER_BAND, PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H, PAGE_HEADER_W, PAGE_W } from '../config/stage';
import { openerHeaderBox } from './catalog';
import type { JournalElement, JournalPageDocV2 } from './chapterTypes';

interface Band {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const pxX = (px: number) => (px / PAGE_W) * 100;
const pxY = (px: number) => (px / PAGE_H) * 100;

/** The header's box in page percent, or null where the page has none. */
function bandOf(page: JournalPageDocV2): Band | null {
  if (page.kind === 'day') {
    return {
      left: pxX(PAGE_CHROME.headerX),
      right: pxX(PAGE_CHROME.headerX + PAGE_HEADER_W.arrived),
      top: pxY(PAGE_CHROME.headerY),
      bottom: pxY(PAGE_CHROME.headerY + PAGE_CHROME.headerH),
    };
  }
  if (page.kind === 'opener') {
    const slot = openerHeaderBox();
    return { left: slot.x, right: slot.x + slot.w, top: slot.y, bottom: slot.y + slot.h };
  }
  return null;
}

function clearElement(element: JournalElement, band: Band): JournalElement {
  const bottom = element.y + element.h;
  const exempt = (HEADER_BAND.exemptTypes as readonly string[]).includes(element.type);
  const inColumn = element.x < band.right && element.x + element.w > band.left;
  if (exempt || !inColumn || element.y >= band.bottom || bottom <= band.top) return element;
  const room = bottom - band.bottom;
  return room >= HEADER_BAND.minHeightPct
    ? { ...element, y: band.bottom, h: room }
    : { ...element, y: band.bottom, h: Math.min(element.h, 100 - band.bottom) };
}

export function clearHeaderBand(page: JournalPageDocV2): JournalPageDocV2 {
  const band = page.layoutId ? null : bandOf(page);
  if (!band) return page;
  const elements = page.elements.map((element) => clearElement(element, band));
  return elements.some((element, i) => element !== page.elements[i]) ? { ...page, elements } : page;
}
