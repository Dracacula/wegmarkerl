import type { TFunction } from 'i18next';
import type { BookLeaf } from '../domain/bookSequence';
import type { PlacedMarker } from '../domain/markerLooks';

/** What a press on a marker of a covered page does, naming the page. */
export function markerLabel(t: TFunction, { marker }: PlacedMarker, leaf: BookLeaf | undefined, todayLabel?: string): string {
  if (marker.today && todayLabel) return todayLabel;
  if (leaf?.number != null) return t('book.markers.open.page', { page: leaf.number });
  if (leaf?.kind === 'cover') return t('book.markers.open.cover');
  return t(leaf?.kind === 'contents' ? 'book.markers.open.contents' : 'book.markers.open.insideCover');
}
