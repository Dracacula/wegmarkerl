import type { GalleryElement, PhotoElement } from './chapterTypes';
import type { ElementRect } from './geometry';
import { parsePhotoFits, type PhotoFit } from './photoFit';

/** What the fit step decided for a photo. Without a box the photo stays in the place it has. */
export interface PlacedPhoto {
  fit?: PhotoFit;
  box?: ElementRect;
}

/** The element with this photo in it. A box the step changed no longer belongs to its layout slot. */
export function withPlacedPhoto({ fit: _old, slotId, ...element }: PhotoElement, attachmentId: string, { fit, box }: PlacedPhoto): PhotoElement {
  const { x, y, w, h } = box ?? element;
  const kept = x === element.x && y === element.y && w === element.w && h === element.h;
  return { ...element, x, y, w, h, attachmentId, ...(kept && slotId ? { slotId } : {}), ...(fit ? { fit } : {}) };
}

export function withGalleryFits({ fits: old, ...gallery }: GalleryElement, changed: Record<string, PhotoFit | undefined>): GalleryElement {
  const fits = parsePhotoFits({ ...old, ...changed });
  return { ...gallery, ...(fits ? { fits } : {}) };
}
