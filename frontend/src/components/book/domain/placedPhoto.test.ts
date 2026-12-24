import { describe, expect, it } from 'vitest';
import type { GalleryElement, PhotoElement } from './chapterTypes';
import { withGalleryFits, withPlacedPhoto } from './placedPhoto';

const photo: PhotoElement = { id: 'p', type: 'photo', attachmentId: 'old', frame: 'taped', caption: 'Hut', slotId: 's1', x: 10, y: 10, w: 30, h: 20, rotation: 2, zIndex: 3, fit: { x: 0, y: 0, zoom: 2 } };
const box = { x: 10, y: 10, w: 30, h: 20 };

describe('withPlacedPhoto', () => {
  it('a new photo drops the old fit and keeps frame, caption and slot', () => {
    expect(withPlacedPhoto(photo, 'new', { box })).toEqual({ id: 'p', type: 'photo', attachmentId: 'new', frame: 'taped', caption: 'Hut', slotId: 's1', ...box, rotation: 2, zIndex: 3 });
  });
  it('a new size leaves the layout slot', () => {
    const next = withPlacedPhoto(photo, 'old', { box: { ...box, w: 44 }, fit: { x: 1, y: 0, zoom: 1 } });
    expect(next).toMatchObject({ w: 44, fit: { x: 1, y: 0, zoom: 1 } });
    expect(next).not.toHaveProperty('slotId');
  });
});

describe('withGalleryFits', () => {
  const gallery = { id: 'g', type: 'gallery', scope: 'all', ...box, rotation: 0, zIndex: 1, fits: { a: { x: 0, y: 0, zoom: 2 }, hidden: { x: 1, y: 1, zoom: 2 } } } as GalleryElement;
  it('changes only the photos that were fitted', () => {
    expect(withGalleryFits(gallery, { a: undefined, b: { x: 0, y: 1, zoom: 1 } }).fits).toEqual({ hidden: { x: 1, y: 1, zoom: 2 }, b: { x: 0, y: 1, zoom: 1 } });
  });
  it('leaves no empty list behind', () => {
    expect(withGalleryFits(gallery, { a: undefined, hidden: undefined })).not.toHaveProperty('fits');
  });
});
