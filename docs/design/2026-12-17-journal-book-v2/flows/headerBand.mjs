import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The client's header band rule (frontend/src/components/book/domain/headerBand.ts) for plain stored documents, so a flow can compare the demo book as the app normalizes it.
 * The app rewrites a legacy page on its first save; a flow must not read that as damage. `headerBand.flowMirror.test.ts` keeps this copy equal to the app's.
 */
const CATALOG = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../shared/journal/catalog.json'), 'utf8'));
const PAGE = Object.freeze({ w: 492, h: 664 });
const DAY_HEADER = Object.freeze({ x: 40, y: 26, h: 64, arrivedW: 300, upcomingW: 412 });
const EXEMPT_TYPES = Object.freeze(['sticker', 'stamp', 'weather', 'divider']);
const MIN_HEIGHT_PCT = 8;

function openerBand() {
  const slots = CATALOG.layouts.find((layout) => layout.id === 'opener.v1').slots;
  const title = slots.find((slot) => slot.id === 'title');
  const beneath = slots.filter((s) => s.y > title.y && s.x < title.x + title.w && s.x + s.w > title.x).map((s) => s.y);
  const bottom = beneath.length > 0 ? Math.min(...beneath) : title.y + title.h;
  return { left: title.x, right: title.x + title.w, top: title.y, bottom };
}

function bandOf(page, upcoming) {
  if (page.kind === 'day') {
    const width = upcoming ? DAY_HEADER.upcomingW : DAY_HEADER.arrivedW;
    return {
      left: (DAY_HEADER.x / PAGE.w) * 100,
      right: ((DAY_HEADER.x + width) / PAGE.w) * 100,
      top: (DAY_HEADER.y / PAGE.h) * 100,
      bottom: ((DAY_HEADER.y + DAY_HEADER.h) / PAGE.h) * 100,
    };
  }
  return page.kind === 'opener' ? openerBand() : null;
}

function clearElement(element, band) {
  const bottom = element.y + element.h;
  const inColumn = element.x < band.right && element.x + element.w > band.left;
  if (EXEMPT_TYPES.includes(element.type) || !inColumn || element.y >= band.bottom || bottom <= band.top) return element;
  const room = bottom - band.bottom;
  return room >= MIN_HEIGHT_PCT ? { ...element, y: band.bottom, h: room } : { ...element, y: band.bottom, h: Math.min(element.h, 100 - band.bottom) };
}

export function clearHeaderBand(page, upcoming = false) {
  const band = page.layoutId ? null : bandOf(page, upcoming);
  return band ? { ...page, elements: page.elements.map((element) => clearElement(element, band)) } : page;
}
