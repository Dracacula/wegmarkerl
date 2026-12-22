import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';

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
