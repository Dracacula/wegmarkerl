import { MARKER_SHADOW_REACH } from '../config/markers';
import { RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from './bookMarkers';
import { leafIndexOf, type BookLeaf } from './bookSequence';
import { edgeBox, stickyHeightPct, type LeafSide, type MarkerEdge, type StageBox } from './markerGeometry';
import { anchorLeafKey } from './markerPlacement';
import { freeLane, ribbonLanes, shownRibbonPct } from './ribbonPlacement';
import type { BookMode } from './stageScale';

/** Not a valid stored id, so no saved marker can ever share it. */
export const TODAY_RIBBON_ID = 'today\0ribbon';

export interface ShownMarker extends JournalMarker {
  today?: boolean;
  tail?: number;
}

export interface PlacedMarker {
  marker: ShownMarker;
  leafKey: string;
  leafIndex: number;
  rank: number;
}

export type PeekSide = MarkerEdge;

export interface MarkerLook {
  marker: ShownMarker;
  side: LeafSide;
  open: boolean;
  mirrored: boolean;
  /** Its page is turned and lies where a single page shows nothing. */
  gone: boolean;
  sides: PeekSide[];
}

export interface TodayRibbon {
  leafKey: string;
  x?: number;
  colour?: string;
}

const pageSide = (leafIndex: number): LeafSide => (leafIndex % 2 === 1 ? 'left' : 'right');
const sheetOf = (leafIndex: number): number => Math.floor(leafIndex / 2);

export const sheetsRead = (leafIndex: number): number => Math.ceil(leafIndex / 2);

const mirrorPct = (pct: number, side: LeafSide): number => (side === 'right' ? pct : 100 - pct);
const spineDistance = ({ marker, leafIndex }: PlacedMarker): number => (mirrorPct(marker.offset ?? 50, pageSide(leafIndex)) / 100) * PAGE_W;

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

export const edgesShownPast = (marker: ShownMarker, side: LeafSide): PeekSide[] => sidesPast(markerExtent(marker), side, MARKER_SHADOW_REACH);

function lookAtSingle({ marker, leafIndex }: PlacedMarker, openIndex: number): MarkerLook {
  const side = pageSide(leafIndex);
  const gone = leafIndex < openIndex;
  const sides = gone ? [] : sidesPast(markerExtent(marker), side).filter((edge) => openIndex !== 0 || edge !== 'left');
  return { marker, side, open: leafIndex === openIndex, mirrored: false, gone, sides };
}

export function lookAt(entry: PlacedMarker, openIndex: number, mode: BookMode): MarkerLook {
  if (mode === 'single') return lookAtSingle(entry, openIndex);
  const { marker, leafIndex } = entry;
  const read = sheetsRead(openIndex);
  const side: LeafSide = sheetOf(leafIndex) < read ? 'left' : 'right';
  const open = side === 'left' ? leafIndex === 2 * read - 1 : leafIndex === 2 * read;
  const mirrored = pageSide(leafIndex) !== side;
  const seen = mirrored ? mirror(marker) : marker;
  return { marker: seen, side, open, mirrored, gone: false, sides: sidesPast(markerExtent(seen), side) };
}

export function movingBetween(from: number, to: number, mode: BookMode): (entry: PlacedMarker) => boolean {
  if (mode === 'single') return ({ leafIndex }) => leafIndex >= Math.min(from, to) && leafIndex < Math.max(from, to);
  const [low, high] = [sheetsRead(from), sheetsRead(to)].sort((a, b) => a - b);
  return ({ leafIndex }) => sheetOf(leafIndex) >= low && sheetOf(leafIndex) < high;
}

export function roomBesideRibbon(ribbon: MarkerLook | undefined, edge: PeekSide): number {
  if (!ribbon) return Infinity;
  const { x, w } = markerExtent(ribbon.marker);
  return Math.max(0, edge === 'right' ? PAGE_W - x - w - RIBBON.hitPad : x - RIBBON.hitPad);
}
