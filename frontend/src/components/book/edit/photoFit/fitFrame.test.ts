import { expect, it } from 'vitest';
import { COVER_FACE } from '../../config/frontMatter';
import { PHOTO_FIT } from '../../config/photoFit';
import { fitFrame, printedWidthPct } from './fitFrame';

it('without a page box the opening is the cover window or the tile', () => {
  expect(fitFrame({ cover: true, pickedSize: null })).toEqual({ box: undefined, frameRatio: COVER_FACE.windowRatio });
  expect(fitFrame({ cover: false, pickedSize: null, tileRatio: 1.5 })).toEqual({ box: undefined, frameRatio: 1.5 });
  expect(fitFrame({ cover: false, pickedSize: null }).frameRatio).toBe(PHOTO_FIT.tileFallbackRatio);
  expect(printedWidthPct(undefined, true)).toBe(PHOTO_FIT.coverWindowPct);
});
