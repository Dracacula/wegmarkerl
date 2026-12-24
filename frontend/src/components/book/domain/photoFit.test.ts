import { describe, expect, it } from 'vitest';
import { boxFor, centreFit, fitImageStyle, isBlurry, parsePhotoFit, parsePhotoFits, pictureIn, panFit, placeBox, presetOf, shapeNear, zoomFit } from './photoFit';

const frame = { w: 200, h: 100 };
const centred = { x: 0.5, y: 0.5, zoom: 1 };

describe('stored fits', () => {
  it('keeps a valid fit and pulls stray numbers back into range', () => {
    expect(parsePhotoFit({ x: 0.2, y: 0.8, zoom: 1.5 })).toEqual({ x: 0.2, y: 0.8, zoom: 1.5 });
    expect(parsePhotoFit({ x: -4, y: 9, zoom: 12 })).toEqual({ x: 0, y: 1, zoom: 3 });
  });

  it('a missing, broken or plain centred fit is no fit', () => {
    for (const raw of [undefined, null, 'x', [], {}, { x: 'a', y: 0, zoom: 1 }, { x: NaN, y: 0, zoom: 1 }, centred]) expect(parsePhotoFit(raw)).toBeUndefined();
  });

  it('a gallery keeps its valid fits only, up to the limit', () => {
    const good = { x: 0, y: 0, zoom: 2 };
    expect(parsePhotoFits({ a: good, b: 'no', c: centred })).toEqual({ a: good });
    expect(parsePhotoFits({ b: null })).toBeUndefined();
    expect(parsePhotoFits([good])).toBeUndefined();
    expect(Object.keys(parsePhotoFits(Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`p${i}`, good])))!)).toHaveLength(60);
  });
});

describe('the picture in its frame', () => {
  it('covers the frame, centred, like a photo without a fit', () => {
    expect(pictureIn(frame, 1, centred)).toEqual({ w: 200, h: 200, left: 0, top: -50 });
  });

  it('never leaves a gap, whatever is dragged', () => {
    for (const [dx, dy] of [[900, 900], [-900, -900], [900, -900]]) {
      const fit = panFit(frame, 1.5, { ...centred, zoom: 2 }, dx, dy);
      const picture = pictureIn(frame, 1.5, fit);
      expect(picture.left).toBeLessThanOrEqual(0);
      expect(picture.top).toBeLessThanOrEqual(0);
      expect(picture.left + picture.w).toBeGreaterThanOrEqual(frame.w - 1e-6);
      expect(picture.top + picture.h).toBeGreaterThanOrEqual(frame.h - 1e-6);
    }
  });

  it('moves exactly as far as the finger', () => {
    const before = pictureIn(frame, 1, { ...centred, zoom: 2 });
    const after = pictureIn(frame, 1, panFit(frame, 1, { ...centred, zoom: 2 }, 13, -7));
    expect(after.left - before.left).toBeCloseTo(13);
    expect(after.top - before.top).toBeCloseTo(-7);
  });

  it('a direction with nothing hidden does not move', () => {
    expect(panFit(frame, 2, centred, 40, 40)).toEqual(centred);
  });

  it('zooming keeps the point under the anchor and stays in range', () => {
    const start = { x: 0.3, y: 0.6, zoom: 1.5 };
    const at = { x: 60, y: 40 };
    const under = (fit: typeof start) => {
      const p = pictureIn(frame, 1.2, fit);
      return [(at.x - p.left) / p.w, (at.y - p.top) / p.h];
    };
    const next = zoomFit(frame, 1.2, start, 2.5, at);
    expect(next.zoom).toBe(2.5);
    expect(under(next)[0]).toBeCloseTo(under(start)[0]);
    expect(under(next)[1]).toBeCloseTo(under(start)[1]);
    expect(zoomFit(frame, 1.2, start, 99).zoom).toBe(3);
    expect(zoomFit(frame, 1.2, start, 0).zoom).toBe(1);
  });

  it('a photo without a fit gets no extra style', () => {
    expect(fitImageStyle(undefined)).toBeUndefined();
    expect(fitImageStyle({ x: 0.25, y: 1, zoom: 2 })).toMatchObject({ width: '200%', height: '200%', maxWidth: 'none', objectPosition: '25% 100%', transform: 'translate(-12.5%, -50%)' });
  });

  it('centreFit is what reset returns to', () => {
    expect(parsePhotoFit(centreFit())).toBeUndefined();
  });
});

describe('shapes and sizes', () => {
  it('every preset is found again from its own box and fits on the page', () => {
    for (const shape of ['portrait', 'landscape', 'square'] as const)
      for (const size of ['small', 'medium', 'large'] as const) {
        const box = boxFor(shape, size);
        expect(presetOf(box)).toEqual({ shape, size });
        expect(box.w).toBeLessThanOrEqual(92);
        expect(box.h).toBeLessThanOrEqual(88);
      }
  });

  it('a box sized by hand has no preset size', () => {
    expect(presetOf({ w: 51, h: 20 })).toEqual({ shape: undefined, size: undefined });
  });

  it('the first shape follows the photo', () => {
    expect([shapeNear(1.5), shapeNear(0.7), shapeNear(1.02)]).toEqual(['landscape', 'portrait', 'square']);
  });

  it('a new size keeps the centre but stays inside the page margins', () => {
    expect(placeBox({ x: 40, y: 40, w: 20, h: 20 }, { w: 30, h: 30 })).toEqual({ x: 35, y: 35, w: 30, h: 30 });
    expect(placeBox({ x: 70, y: 2, w: 20, h: 10 }, { w: 88, h: 40 })).toEqual({ x: 6, y: 6, w: 88, h: 40 });
  });

  it('an unchanged size leaves the place alone, even over the page edge', () => {
    const box = { x: -5, y: 90, w: 30, h: 30 };
    expect(placeBox(box, { w: 30, h: 30 })).toEqual(box);
  });
});

describe('sharpness', () => {
  it('warns when the visible part has too few pixels for the size', () => {
    const large = boxFor('landscape', 'large');
    const small = boxFor('landscape', 'small');
    expect(isBlurry({ w: 640, h: 480 }, 4 / 3, { ...centred, zoom: 1 }, large.w)).toBe(false);
    expect(isBlurry({ w: 640, h: 480 }, 4 / 3, { ...centred, zoom: 1.5 }, large.w)).toBe(true);
    expect(isBlurry({ w: 640, h: 480 }, 4 / 3, { ...centred, zoom: 1.5 }, small.w)).toBe(false);
  });

  it('judges a large original by the version the page shows', () => {
    expect(isBlurry({ w: 8000, h: 6000 }, 4 / 3, { ...centred, zoom: 2.5 }, 88)).toBe(true);
  });
});
