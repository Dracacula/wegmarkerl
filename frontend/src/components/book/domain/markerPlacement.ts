import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import type { LeafSide } from './markerAdd';
import { spineSideOf } from './markerGeometry';
import { pageSideOf } from './spine';

const FRONT_MATTER_LEAF: Record<string, (leaf: BookLeaf) => boolean> = {
  cover: (leaf) => leaf.kind === 'cover',
  bookplate: (leaf) => leaf.kind === 'inside-cover',
  contents: (leaf) => leaf.kind === 'contents' && (leaf.pageIndex ?? 0) === 0,
};

/** The leaf a marker is pinned to, or undefined when its page or chapter is gone: such a marker is simply not drawn, and undoing the deletion brings it back. */
export function anchorLeafKey(marker: JournalMarker, sequence: readonly BookLeaf[], pageIdOf: (leaf: BookLeaf) => string | undefined): string | undefined {
  const { chapterTripId, pageId, frontMatter } = marker.anchor;
  if (frontMatter !== undefined) return sequence.find((leaf) => FRONT_MATTER_LEAF[frontMatter]?.(leaf))?.key;
  if (!chapterTripId) return undefined;
  const own = sequence.filter((leaf) => leaf.tripId === chapterTripId && leaf.kind !== 'padding');
  if (pageId !== undefined) return own.find((leaf) => pageIdOf(leaf) === pageId)?.key;
  return (own.find((leaf) => leaf.kind === 'opener') ?? own[0])?.key;
}

/** Markers by the visible leaf they are drawn on, in document order. A leaf with none has no entry. */
export function markersOnLeaves(
  markers: readonly JournalMarker[],
  sequence: readonly BookLeaf[],
  visibleKeys: readonly string[],
  pageIdOf: (leaf: BookLeaf) => string | undefined
): Map<string, JournalMarker[]> {
  const shown = new Map<string, JournalMarker[]>();
  for (const marker of markers) {
    const key = anchorLeafKey(marker, sequence, pageIdOf);
    if (key === undefined || !visibleKeys.includes(key)) continue;
    const list = shown.get(key);
    if (list) list.push(marker);
    else shown.set(key, [marker]);
  }
  return shown;
}

export interface MarkerSlot {
  /** 0 is the first leaf of the frame, 1 the second. */
  index: 0 | 1;
  /** The leaf the slot shows: a marker dropped on it anchors there. */
  leafKey: string;
  markers: readonly JournalMarker[];
  /** Position of each marker in the document: a later sticky lies over an earlier one on either page. */
  ranks?: Readonly<Record<string, number>>;
  /** The edge past which nothing shows: the spine, while the facing page is not on screen. */
  clip?: LeafSide;
}

export function markerSlots(
  markers: readonly JournalMarker[],
  sequence: readonly BookLeaf[],
  view: { left?: BookLeaf; right?: BookLeaf; leftVoid: boolean },
  pageIdOf: (leaf: BookLeaf) => string | undefined
): MarkerSlot[] {
  const { left, right, leftVoid } = view;
  const shown = markersOnLeaves(markers, sequence, [left, right].flatMap((leaf) => (leaf ? [leaf.key] : [])), pageIdOf);
  const ranks = Object.fromEntries(markers.map((marker, at) => [marker.id, at]));
  const lone = leftVoid || (left && right) ? undefined : (left ?? right);
  const clip = lone && lone.key !== sequence[0]?.key ? spineSideOf(pageSideOf(lone.key, sequence)) : undefined;
  return [
    ...(left ? [{ index: 0 as const, leafKey: left.key, markers: shown.get(left.key) ?? [], ranks, clip }] : []),
    ...(right ? [{ index: (left || leftVoid ? 1 : 0) as 0 | 1, leafKey: right.key, markers: shown.get(right.key) ?? [], ranks, clip }] : []),
  ];
}
