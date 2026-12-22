import type { JournalMarkerAnchor } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { addTargetFor } from './markerAdd';
import type { LeafSide } from './markerGeometry';
import { clampSticky, crossSpine, spineSideOf, type StickyBox } from './markerGeometry';

/** The cover is a right page; after it the pages alternate left and right, on screen or not. */
export function pageSideOf(leafKey: string, sequence: readonly BookLeaf[]): LeafSide {
  const at = sequence.findIndex((leaf) => leaf.key === leafKey);
  return at > 0 && at % 2 === 1 ? 'left' : 'right';
}

export interface SpineContext {
  sequence: readonly BookLeaf[];
  /** Keys of the leaves on screen: a note never leaves for a page that is not shown. */
  visible: readonly (string | undefined)[];
  pageIdOf(leaf: BookLeaf): string | undefined;
}

/** Where a sticky lands: `box` is unclamped and relative to the leaf `leafKey`; `anchor` is set when it moves to the facing page. */
export function placeSticky(box: StickyBox, leafKey: string, { sequence, visible, pageIdOf }: SpineContext): { box: StickyBox; anchor?: JournalMarkerAnchor } {
  const side = pageSideOf(leafKey, sequence);
  const crossed = crossSpine(box, side);
  const at = sequence.findIndex((leaf) => leaf.key === leafKey);
  const facing = crossed && at > 0 ? sequence[side === 'left' ? at + 1 : at - 1] : undefined;
  const anchor = facing && visible.includes(facing.key) ? addTargetFor('sticky', { right: facing }, pageIdOf)?.anchor : undefined;
  return crossed && anchor ? { anchor, box: clampSticky(crossed.box, spineSideOf(crossed.side)) } : { box: clampSticky(box, spineSideOf(side)) };
}
