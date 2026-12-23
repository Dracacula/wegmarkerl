import type { JournalTripDto } from '@/lib/types';
import { DESIGN } from '../config/design';
import { FIT_TILE_ATTR } from '../config/photoFit';
import { CHAPTER_LIMITS } from '../config/stage';
import { createClientId, getMaxZIndex, type JournalDocumentV2, type JournalElement, type JournalPageDocV2 } from '../domain/chapterDocument';
import { moveElementAcross } from '../domain/crossDocument';
import { galleryPhotos } from '../domain/galleryPhotos';
import { clampMove } from '../domain/geometry';
import { photoImage } from '../domain/photoImage';
import { withGalleryFits, withPlacedPhoto } from '../domain/placedPhoto';
import { resolveDrop } from '../domain/reparent';
import type { DropResult } from './useDragController';
import type { PhotoFitRequest } from './usePhotoPicker';

/** A free copy beside the original, on top; null when the page is full. */
export function duplicateOf(element: JournalElement, page: JournalPageDocV2): JournalElement | null {
  if (page.elements.length >= CHAPTER_LIMITS.elementsPerPage) return null;
  const { slotId: _slot, ...free } = element;
  return {
    ...free,
    id: createClientId(),
    ...clampMove({ x: element.x + DESIGN.duplicateOffsetPct, y: element.y + DESIGN.duplicateOffsetPct, w: element.w, h: element.h }),
    zIndex: getMaxZIndex(page) + 1,
  } as JournalElement;
}

function tileRatioOf(elementId: string, photoId: string): number | undefined {
  const tile = document.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(elementId)}"] [${FIT_TILE_ATTR}="${CSS.escape(photoId)}"]`);
  return tile?.offsetWidth && tile.offsetHeight ? tile.offsetWidth / tile.offsetHeight : undefined;
}

type Write = (change: (current: JournalElement) => JournalElement) => void;

/** What the fit dialog opens for a photo or a gallery; null for anything without a picture to crop. */
export function fitRequest(element: JournalElement, trip: () => JournalTripDto | undefined, photoId: string | undefined, write: Write): PhotoFitRequest | null {
  if (element.type === 'photo') {
    return {
      subject: { items: [{ id: element.attachmentId, src: photoImage(element.attachmentId, '', 'page').preview, label: element.caption ?? '', fit: element.fit }], index: 0, element },
      onDone: ({ fits, box }) => write((current) => (current.type === 'photo' && box ? withPlacedPhoto(current, current.attachmentId, { box, fit: fits[current.attachmentId] }) : current)),
    };
  }
  const found = trip();
  if (element.type !== 'gallery' || !found) return null;
  const photos = galleryPhotos(found, element);
  if (photos.length === 0) return null;
  return {
    subject: {
      items: photos.map(({ id, label }) => ({ id, src: photoImage(id, '', 'page').preview, label, fit: element.fits?.[id], tileRatio: tileRatioOf(element.id, id) })),
      index: Math.max(0, photos.findIndex((photo) => photo.id === photoId)),
    },
    onDone: ({ fits }) => write((current) => (current.type === 'gallery' ? withGalleryFits(current, fits) : current)),
  };
}

/** Writes a drag's outcome: within its own chapter, or out of one and into another. */
export function applyDrop(result: DropResult, getDoc: (tripId: string) => JournalDocumentV2 | undefined, update: (tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => void) {
  const carry = { elementId: result.elementId, fromPageId: result.fromPageId, originBox: result.originBox };
  const target = result.toPageId ? { pageId: result.toPageId, box: result.box } : null;
  const toTripId = result.toTripId ?? result.tripId;
  const from = getDoc(result.tripId);
  const to = getDoc(toTripId);
  const crossed = target && toTripId !== result.tripId && from && to ? moveElementAcross(from, carry.fromPageId, carry.elementId, to, target.pageId, target.box) : null;
  if (crossed) {
    update(result.tripId, () => crossed.from);
    update(toTripId, () => crossed.to);
  } else {
    update(result.tripId, (doc) => resolveDrop(doc, carry, toTripId === result.tripId ? target : null));
  }
}
