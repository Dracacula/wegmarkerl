import catalogJson from '@shared/journal/catalog.json';
import { markUserArranged, type JournalElement, type JournalPageDocV2, type StickyDesign } from './chapterTypes';

export interface LayoutSlot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accepts: readonly string[];
}

export interface JournalLayout {
  id: string;
  name: string;
  internal: boolean;
  slots: readonly LayoutSlot[];
}

interface AutopilotRule {
  minPhotos?: number;
  maxPhotos?: number;
  hasStops?: boolean;
  hasTicket?: boolean;
  layout: string;
}

interface CoverOptions {
  linens: readonly string[];
  foils: readonly string[];
  emblems: readonly string[];
  fronts: readonly string[];
  labelShapes: readonly string[];
  labelPapers: readonly string[];
  windowShapes: readonly string[];
}

interface MarkerCatalog {
  kinds: readonly string[];
  edges: readonly string[];
  frontMatter: readonly string[];
  stickyTints: readonly string[];
  max: number;
  stickyDesigns: readonly string[];
  stickyTextMax: number;
  stickyTitleMax: number;
  maxOverhangFraction: number;
  spineOverhangFraction: number;
  stage: { w: number; h: number };
  sticky: { minW: number; maxW: number; minRotation: number; maxRotation: number };
}

interface CatalogFile {
  layouts: JournalLayout[];
  cover: CoverOptions;
  tabColours: readonly string[];
  dividers: readonly string[];
  contents: { designs: readonly string[]; days: readonly string[] };
  bookplate: { designs: readonly string[] };
  markers: MarkerCatalog;
  autopilot: AutopilotRule[];
}

const catalog: CatalogFile = catalogJson;

export const LAYOUTS: readonly JournalLayout[] = catalog.layouts;
export const COVER_OPTIONS: CoverOptions = catalog.cover;
export const TAB_COLOURS: readonly string[] = catalog.tabColours;
export const DIVIDERS: readonly string[] = catalog.dividers;
export const CONTENTS_OPTIONS = catalog.contents;
export const BOOKPLATE_OPTIONS = catalog.bookplate;
export const MARKER_CATALOG: MarkerCatalog = catalog.markers;

export const stickyDesignOf = (raw: unknown): StickyDesign | undefined =>
  typeof raw === 'string' && MARKER_CATALOG.stickyDesigns.includes(raw) ? (raw as StickyDesign) : undefined;

const LAYOUT_BY_ID = new Map(LAYOUTS.map((layout) => [layout.id, layout]));

const OPENER_LAYOUT_ID = 'opener.v1';
const OPENER_TITLE_SLOT = 'title';

export function findLayout(id: string | null | undefined): JournalLayout | undefined {
  return id ? LAYOUT_BY_ID.get(id) : undefined;
}

/** The opener's title box: the title slot, run down to the slot beneath it so a two-line title keeps its dates and countries. Every opener uses it, also a migrated one without a layoutId. */
export function openerHeaderBox(): Pick<LayoutSlot, 'x' | 'y' | 'w' | 'h'> {
  const slots = findLayout(OPENER_LAYOUT_ID)?.slots ?? [];
  const title = slots.find((s) => s.id === OPENER_TITLE_SLOT);
  if (!title) throw new Error('The layout catalog has no opener title slot');
  const beneath = slots.filter((s) => s.y > title.y && s.x < title.x + title.w && s.x + s.w > title.x).map((s) => s.y);
  const bottom = beneath.length > 0 ? Math.min(...beneath) : title.y + title.h;
  return { x: title.x, y: title.y, w: title.w, h: bottom - title.y };
}

/** First slot of the page's layout that accepts `kind` and that no element holds via `slotId`. */
export function firstFreeSlot(page: JournalPageDocV2, kind: string): LayoutSlot | undefined {
  const layout = findLayout(page.layoutId);
  if (!layout) return undefined;
  const held = new Set(page.elements.map((el) => el.slotId));
  return layout.slots.find((slot) => slot.accepts.includes(kind) && !held.has(slot.id));
}

type Placed = Pick<JournalElement, 'id' | 'type' | 'x' | 'y' | 'zIndex'>;

/** Reading order (y, x, zIndex), stable; each slot in order takes the first unassigned element it accepts. */
export function assignElementsToSlots(
  layout: JournalLayout,
  elements: readonly Placed[]
): Record<string, string> {
  const ordered = [...elements].sort((a, b) => a.y - b.y || a.x - b.x || a.zIndex - b.zIndex);
  const taken = new Set<string>();
  const assignment: Record<string, string> = {};

  for (const slot of layout.slots) {
    const match = ordered.find((el) => !taken.has(el.id) && slot.accepts.includes(el.type));
    if (match) {
      taken.add(match.id);
      assignment[match.id] = slot.id;
    }
  }
  return assignment;
}

function matchingRules(photoCount: number, hasStops: boolean, hasTicket: boolean): string[] {
  return catalog.autopilot
    .filter(
      (rule) =>
        photoCount >= (rule.minPhotos ?? 0) &&
        (rule.maxPhotos === undefined || photoCount <= rule.maxPhotos) &&
        (rule.hasStops === undefined || rule.hasStops === hasStops) &&
        (rule.hasTicket === undefined || rule.hasTicket === hasTicket)
    )
    .map((rule) => rule.layout);
}

export function chooseAutopilotLayout(
  photoCount: number,
  hasStops: boolean,
  hasTicket = false
): string {
  const [first] = matchingRules(photoCount, hasStops, hasTicket);
  if (!first) throw new Error('The autopilot rule in catalog.json must match every input.');
  return first;
}

const SUGGESTION_COUNT = 3;

/** The autopilot choice first, then up to two further distinct matching layouts. */
export function suggestLayouts(
  photoCount: number,
  hasStops: boolean,
  hasTicket = false
): string[] {
  return [...new Set(matchingRules(photoCount, hasStops, hasTicket))].slice(0, SUGGESTION_COUNT);
}

/** Moves assigned elements into their slot rects; leftovers keep their geometry. Nothing is deleted. */
export function applyLayout(page: JournalPageDocV2, layoutId: string): JournalPageDocV2 {
  const layout = findLayout(layoutId);
  if (!layout) return page;

  const assignment = assignElementsToSlots(layout, page.elements);
  const elements = page.elements.map((el): JournalElement => {
    const slotId = assignment[el.id];
    if (!slotId) {
      const { slotId: _stale, ...free } = el;
      return free as JournalElement;
    }
    const slot = layout.slots.find((s) => s.id === slotId)!;
    return { ...el, slotId, x: slot.x, y: slot.y, w: slot.w, h: slot.h, rotation: 0 };
  });

  return markUserArranged({ ...page, layoutId, elements });
}
