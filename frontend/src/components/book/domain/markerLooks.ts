import { MARKER_SHADOW_REACH } from '../config/markers';
import { RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from './bookMarkers';
import { leafIndexOf, type BookLeaf } from './bookSequence';
import type { LeafSide } from './markerAdd';
import { edgeBox, stickyHeightPct, type MarkerEdge, type StageBox } from './markerGeometry';
import { anchorLeafKey } from './markerPlacement';
import { shownRibbonPct } from './ribbonPlacement';
import type { BookMode } from './stageScale';

/** Not a valid stored id, so no saved marker can ever share it. */
export const TODAY_RIBBON_ID = 'today\0ribbon';

export interface ShownMarker extends JournalMarker {
  /** The book's own ribbon on the page of today. Without a colour it is of the metal of the cover. */
  today?: boolean;
  /** How far a ribbon hangs below the page, in stage px. */
  tail?: number;
}

/** A marker with the leaf it belongs to. Nothing here depends on where the book is open. */
export interface PlacedMarker {
  marker: ShownMarker;
  leafKey: string;
  leafIndex: number;
  rank: number;
}

export type PeekSide = 'top' | 'right' | 'bottom' | 'left';

/** A placed marker as it is seen while the book is open at one leaf. */
export interface MarkerLook {
  marker: ShownMarker;
  /** The side of the spine its sheet lies on; on a single page the side its page has in the book. */
  side: LeafSide;
  /** Its page is on screen; otherwise only what sticks out past the page shows. */
  open: boolean;
  /** Its page lies face down: the blank back shows. */
  mirrored: boolean;
  sides: PeekSide[];
}

export interface TodayRibbon {
  leafKey: string;
  x?: number;
  colour?: string;
}

const pageSide = (leafIndex: number): LeafSide => (leafIndex % 2 === 1 ? 'left' : 'right');
const sheetOf = (leafIndex: number): number => Math.floor(leafIndex / 2);

/** How many sheets lie on the left while this leaf is on screen. */
export const sheetsRead = (leafIndex: number): number => Math.ceil(leafIndex / 2);

const LANE = { min: RIBBON.foldPx + RIBBON.w / 2, max: PAGE_W - RIBBON.edgePx - RIBBON.w / 2 } as const;
/** Rounding must not make a place that was just free look taken. */
const LANE_SLACK = 0.05;
/** More ribbons than fit at full distance stand this much closer, step by step. */
const CROWDED_SHRINK = 0.7;

/** The free place nearest to `wish`; with `beyond`, only on that side of it. Undefined when none keeps `gap`. */
function freeLane(wish: number, others: readonly number[], folded: boolean, gap: number, beyond?: { from: number; dir: 1 | -1 }): number | undefined {
  const taken = folded ? others.flatMap((at) => [at, PAGE_W - at]) : others;
  const at = Math.min(LANE.max, Math.max(LANE.min, wish));
  return [at, ...taken.flatMap((other) => [other - gap, other + gap])]
    .filter((lane) => lane >= LANE.min && lane <= LANE.max && (!beyond || (lane - beyond.from) * beyond.dir > LANE_SLACK) && taken.every((other) => Math.abs(other - lane) >= gap - LANE_SLACK))
    .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
}

/**
 * Keeps ribbons apart: each takes the free place nearest to its own, and one that comes later gives way to those before it, so
 * nothing already in the book is pushed aside. The places are distances from the spine, which a page turn does not change. A single
 * page shows the ribbons of both sides on one leaf (`folded`), where one may also not lie on the mirror image of another.
 */
export function ribbonLanes(distances: readonly number[], folded = false): number[] {
  const lanes: number[] = [];
  for (const wish of distances) {
    let gap: number = RIBBON.gap;
    let lane = freeLane(wish, lanes, folded, gap);
    while (lane === undefined) {
      gap *= CROWDED_SHRINK;
      lane = freeLane(wish, lanes, folded, gap);
    }
    lanes.push(lane);
  }
  return lanes;
}

const mirrorPct = (pct: number, side: LeafSide): number => (side === 'right' ? pct : 100 - pct);
const spineDistance = ({ marker, leafIndex }: PlacedMarker): number => (mirrorPct(marker.offset ?? 50, pageSide(leafIndex)) / 100) * PAGE_W;

/** Every marker of the book on its leaf, with the today ribbon among the ribbons. A marker whose page is gone is left out. */
export function placeMarkers(
  markers: readonly JournalMarker[],
  sequence: readonly BookLeaf[],
  pageIdOf: (leaf: BookLeaf) => string | undefined,
  today?: TodayRibbon,
  mode: BookMode = 'spread'
): PlacedMarker[] {
  const placed: PlacedMarker[] = markers.flatMap((marker, rank) => {
    const leafKey = anchorLeafKey(marker, sequence, pageIdOf);
    return leafKey === undefined ? [] : [{ marker, leafKey, leafIndex: leafIndexOf(sequence, leafKey), rank }];
  });
  const todayIndex = today ? leafIndexOf(sequence, today.leafKey) : -1;
  if (today && todayIndex >= 0) {
    const side = pageSide(todayIndex);
    const left = (shownRibbonPct(today.x, side) / 100) * PAGE_W + (side === 'left' ? PAGE_W : 0);
    const marker: ShownMarker = { id: TODAY_RIBBON_ID, kind: 'ribbon', anchor: {}, edge: 'top', offset: ((left + RIBBON.w / 2) / PAGE_W) * 100, colour: today.colour, today: true };
    placed.push({ marker, leafKey: today.leafKey, leafIndex: todayIndex, rank: markers.length });
  }

  const ribbons = placed.filter(({ marker }) => marker.kind === 'ribbon');
  const lanes = ribbonLanes(ribbons.map(spineDistance), mode === 'single');
  const byLane = [...ribbons].sort((a, b) => lanes[ribbons.indexOf(a)] - lanes[ribbons.indexOf(b)]);
  return placed.map((entry) => {
    const at = ribbons.indexOf(entry);
    if (at < 0) return entry;
    const offset = mirrorPct((lanes[at] / PAGE_W) * 100, pageSide(entry.leafIndex));
    const tail = entry.marker.today ? RIBBON.drop : RIBBON.tails[byLane.indexOf(entry) % RIBBON.tails.length];
    return { ...entry, marker: { ...entry.marker, offset, tail } };
  });
}

/**
 * Where a ribbon that is placed or moved comes to rest among the others: `offset` (page %) or the nearest free place.
 * `heading` is a step by key: it goes on past a neighbour that way, or stays when there is no room.
 */
export function settledOffset(ribbon: { id: string; offset: number; leafIndex: number }, placed: readonly PlacedMarker[], mode: BookMode, heading?: { from: number; dir: 1 | -1 }): number {
  const side = pageSide(ribbon.leafIndex);
  const lane = (pct: number) => (mirrorPct(pct, side) / 100) * PAGE_W;
  const others = placed.filter(({ marker }) => marker.kind === 'ribbon' && marker.id !== ribbon.id).map(spineDistance);
  const beyond = heading && { from: lane(heading.from), dir: (side === 'right' ? heading.dir : -heading.dir) as 1 | -1 };
  const at = freeLane(lane(ribbon.offset), others, mode === 'single', RIBBON.gap, beyond);
  if (at === undefined) return heading ? heading.from : ribbon.offset;
  return Math.round(mirrorPct((at / PAGE_W) * 100, side) * 100) / 100;
}

const MIRRORED_EDGE: Record<MarkerEdge, MarkerEdge> = { top: 'top', bottom: 'bottom', left: 'right', right: 'left' };

function mirror(marker: ShownMarker): ShownMarker {
  const blank = { ...marker, text: '', title: '' };
  if (marker.kind === 'sticky') return { ...blank, x: 100 - (marker.x ?? 0) - (marker.w ?? 0), rotation: marker.rotation ? -marker.rotation : marker.rotation };
  const edge = marker.edge as MarkerEdge;
  const along = edge === 'top' || edge === 'bottom';
  return { ...blank, edge: MIRRORED_EDGE[edge], offset: along ? 100 - (marker.offset ?? 50) : marker.offset };
}

/** The upright box around the marker on its page, in stage px. */
export function markerExtent(marker: ShownMarker): StageBox {
  if (marker.kind !== 'sticky') return edgeBox(marker.kind, marker.edge as MarkerEdge, marker.offset ?? 50, marker.tail);
  const w = ((marker.w ?? 0) / 100) * PAGE_W;
  const h = (stickyHeightPct(marker.w ?? 0) / 100) * PAGE_H;
  const turn = ((marker.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const boxW = w * cos + h * sin;
  const boxH = w * sin + h * cos;
  return { x: ((marker.x ?? 0) / 100) * PAGE_W + (w - boxW) / 2, y: ((marker.y ?? 0) / 100) * PAGE_H + (h - boxH) / 2, w: boxW, h: boxH };
}

function sidesPast({ x, y, w, h }: StageBox, side: LeafSide, around = 0): PeekSide[] {
  const past: [PeekSide, boolean][] = [
    ['top', y < around],
    ['right', side === 'right' && x + w > PAGE_W - around],
    ['left', side === 'left' && x < around],
    ['bottom', y + h > PAGE_H - around],
  ];
  return past.filter(([, is]) => is).map(([edge]) => edge);
}

/** The page edges a marker shows past, its shadow included. */
export const edgesShownPast = (marker: ShownMarker, side: LeafSide): PeekSide[] => sidesPast(markerExtent(marker), side, MARKER_SHADOW_REACH);

/** A single page has no other side for a turned sheet to lie on: a marker keeps its own place, and at the spine of the closed cover nothing sticks out. */
function lookAtSingle({ marker, leafIndex }: PlacedMarker, openIndex: number): MarkerLook {
  const side = pageSide(leafIndex);
  const sides = sidesPast(markerExtent(marker), side).filter((edge) => openIndex !== 0 || edge !== 'left');
  return { marker, side, open: leafIndex === openIndex, mirrored: false, sides };
}

export function lookAt(entry: PlacedMarker, openIndex: number, mode: BookMode): MarkerLook {
  if (mode === 'single') return lookAtSingle(entry, openIndex);
  const { marker, leafIndex } = entry;
  const read = sheetsRead(openIndex);
  const side: LeafSide = sheetOf(leafIndex) < read ? 'left' : 'right';
  const open = side === 'left' ? leafIndex === 2 * read - 1 : leafIndex === 2 * read;
  const mirrored = pageSide(leafIndex) !== side;
  const seen = mirrored ? mirror(marker) : marker;
  return { marker: seen, side, open, mirrored, sides: sidesPast(markerExtent(seen), side) };
}

/** Whether a marker's sheet changes sides when an open spread goes from one leaf to another. */
export function movingBetween(from: number, to: number): (entry: PlacedMarker) => boolean {
  const [low, high] = [sheetsRead(from), sheetsRead(to)].sort((a, b) => a - b);
  return ({ leafIndex }) => sheetOf(leafIndex) >= low && sheetOf(leafIndex) < high;
}

/** How far a press area at a side edge may reach into the page, in stage px: up to the press area of the open today ribbon, which lies below it. */
export function roomBesideRibbon(ribbon: MarkerLook | undefined, edge: PeekSide): number {
  if (!ribbon) return Infinity;
  const { x, w } = markerExtent(ribbon.marker);
  return Math.max(0, edge === 'right' ? PAGE_W - x - w - RIBBON.hitPad : x - RIBBON.hitPad);
}
