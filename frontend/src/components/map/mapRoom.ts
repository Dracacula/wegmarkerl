/** The page's bars and the map's own controls below them move together. */
export const BAR_SLIDE = 'transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none';

/** What the page lays over the top and the bottom of the map, in pixels. */
export interface CoveredArea {
  top: number;
  bottom: number;
}

/** Room for a pin (28 px) and a little air around it. */
const EDGE_PX = 64;
/** On touch screens the search field and the button column end 56 px from the edge. */
const BELOW_SEARCH_PX = 84;
const BESIDE_BUTTONS_PX = 76;
/** The open part never gets smaller than this for the sake of the air around the pins. */
const SMALLEST_OPEN_PX = 80;

/** Two margins, made smaller together when there is not enough space for both. */
function squeeze(first: number, second: number, space: number): [number, number] {
  const scale = Math.min(1, Math.max(0, space - SMALLEST_OPEN_PX) / (first + second));
  return [Math.floor(first * scale), Math.floor(second * scale)];
}

/** Padding that keeps every pin of a day where it can be seen. */
export function fitPadding(size: { width: number; height: number }, covered: CoveredArea | undefined, hasSearch: boolean) {
  if (!covered) return { top: EDGE_PX, bottom: EDGE_PX, left: EDGE_PX, right: EDGE_PX };
  const [top, bottom] = squeeze(hasSearch ? BELOW_SEARCH_PX : EDGE_PX, EDGE_PX, size.height - covered.top - covered.bottom);
  const [left, right] = squeeze(EDGE_PX, BESIDE_BUTTONS_PX, size.width);
  return { top: covered.top + top, bottom: covered.bottom + bottom, left, right };
}

/** From the middle of the map to the middle of its open part. */
export function visibleOffset(covered: CoveredArea | undefined): [number, number] {
  return covered ? [0, (covered.top - covered.bottom) / 2] : [0, 0];
}
