import catalogJson from '@shared/journal/catalog.json';
import type { JournalElement, JournalPageDocV2 } from './chapterDocument';
import { markUserArranged } from './chapterDocument';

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
}

interface CatalogFile {
  layouts: JournalLayout[];
  cover: CoverOptions;
  autopilot: AutopilotRule[];
}

const catalog: CatalogFile = catalogJson;

export const LAYOUTS: readonly JournalLayout[] = catalog.layouts;
export const COVER_OPTIONS: CoverOptions = catalog.cover;

const LAYOUT_BY_ID = new Map(LAYOUTS.map((layout) => [layout.id, layout]));

export function findLayout(id: string | null | undefined): JournalLayout | undefined {
  return id ? LAYOUT_BY_ID.get(id) : undefined;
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
