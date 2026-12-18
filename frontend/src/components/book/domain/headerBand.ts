import { HEADER_BAND, PAGE_CHROME } from '../config/pageChrome';
import { PAGE_H, PAGE_HEADER_W, PAGE_W } from '../config/stage';
import { openerHeaderBox } from './catalog';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from './chapterTypes';

interface Band {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const pxX = (px: number) => (px / PAGE_W) * 100;
const pxY = (px: number) => (px / PAGE_H) * 100;

/** The header's box in page percent, or null where the page has none. An upcoming day's header is wider: it holds the pencil mark. */
function bandOf(page: JournalPageDocV2, upcoming: boolean): Band | null {
  if (page.kind === 'day') {
    return {
      left: pxX(PAGE_CHROME.headerX),
      right: pxX(PAGE_CHROME.headerX + PAGE_HEADER_W[upcoming ? 'upcoming' : 'arrived']),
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

/**
 * The invariant: on a day or opener page without a layout, content blocks never start inside the header band.
 * Idempotent, so it runs when a chapter is parsed and whenever the user edits geometry. Where the page is not known to be upcoming, the narrower arrived header applies.
 */
export function clearHeaderBand(page: JournalPageDocV2, upcoming = false): JournalPageDocV2 {
  const band = page.layoutId ? null : bandOf(page, upcoming);
  if (!band) return page;
  const elements = page.elements.map((element) => clearElement(element, band));
  return elements.some((element, i) => element !== page.elements[i]) ? { ...page, elements } : page;
}

/** The rule for every page of a chapter, each day page by its own upcoming state; the same object comes back when nothing moves. */
export function clearHeaderBands(
  doc: JournalDocumentV2,
  upcomingOf: (page: JournalPageDocV2) => boolean,
): JournalDocumentV2 {
  const pages = doc.pages.map((page) => clearHeaderBand(page, page.kind === 'day' && upcomingOf(page)));
  return pages.some((page, i) => page !== doc.pages[i]) ? { ...doc, pages } : doc;
}
