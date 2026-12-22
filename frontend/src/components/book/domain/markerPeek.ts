import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from './bookMarkers';
import { leafIndexOf, type BookLeaf } from './bookSequence';
import { anchorLeafKey } from './markerPlacement';
import { edgeBox, stickyHeightPct, type EdgeKind, type MarkerEdge, type StageBox } from './markerGeometry';
import { pageSideOf } from './spine';

/** The spine is left out: overhang towards it never shows on a closed book. */
export type PeekSide = 'top' | 'right' | 'bottom';

export interface PeekMarker {
  /** Where it lies on the closed book, as if on a right-hand page. */
  marker: JournalMarker;
  /** It hangs on a left-hand page, which lies face down: its blank back shows, mirrored. */
  mirrored: boolean;
  sides: PeekSide[];
}

const MIRRORED_EDGE: Record<MarkerEdge, MarkerEdge> = { top: 'top', bottom: 'bottom', left: 'right', right: 'left' };

function mirror(marker: JournalMarker): JournalMarker {
  const blank = { ...marker, text: '', title: '' };
  if (marker.kind === 'sticky') return { ...blank, x: 100 - (marker.x ?? 0) - (marker.w ?? 0), rotation: marker.rotation ? -marker.rotation : marker.rotation };
  const edge = marker.edge as MarkerEdge;
  const along = edge === 'top' || edge === 'bottom';
  return { ...blank, edge: MIRRORED_EDGE[edge], offset: along ? 100 - (marker.offset ?? 50) : marker.offset };
}

/** The upright box around the marker on its page, in stage px. */
function extent(marker: JournalMarker): StageBox {
  if (marker.kind !== 'sticky') return edgeBox(marker.kind as EdgeKind, marker.edge as MarkerEdge, marker.offset ?? 50);
  const w = ((marker.w ?? 0) / 100) * PAGE_W;
  const h = (stickyHeightPct(marker.w ?? 0) / 100) * PAGE_H;
  const turn = ((marker.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const boxW = w * cos + h * sin;
  const boxH = w * sin + h * cos;
  return { x: ((marker.x ?? 0) / 100) * PAGE_W + (w - boxW) / 2, y: ((marker.y ?? 0) / 100) * PAGE_H + (h - boxH) / 2, w: boxW, h: boxH };
}

function sidesPast({ x, y, w, h }: StageBox): PeekSide[] {
  const past: [PeekSide, boolean][] = [['top', y < 0], ['right', x + w > PAGE_W], ['bottom', y + h > PAGE_H]];
  return past.filter(([, is]) => is).map(([side]) => side);
}

/**
 * The inside-page markers that stick out of the closed book, bottom first: a later page lies under an earlier one,
 * and within a page the edge markers lie under the stickies. Front cover markers are drawn on the cover itself.
 */
export function peekingMarkers(markers: readonly JournalMarker[], sequence: readonly BookLeaf[], pageIdOf: (leaf: BookLeaf) => string | undefined): PeekMarker[] {
  const found: (PeekMarker & { page: number })[] = [];
  for (const marker of markers) {
    if (marker.anchor.frontMatter === 'cover') continue;
    const key = anchorLeafKey(marker, sequence, pageIdOf);
    if (key === undefined) continue;
    const mirrored = pageSideOf(key, sequence) === 'left';
    const shown = mirrored ? mirror(marker) : marker;
    const sides = sidesPast(extent(shown));
    if (sides.length > 0) found.push({ marker: shown, mirrored, sides, page: leafIndexOf(sequence, key) });
  }
  const above = (peek: PeekMarker) => Number(peek.marker.kind === 'sticky');
  return found.sort((a, b) => b.page - a.page || above(a) - above(b)).map(({ marker, mirrored, sides }) => ({ marker, mirrored, sides }));
}
