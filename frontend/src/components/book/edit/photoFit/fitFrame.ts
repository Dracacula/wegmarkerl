import { COVER_FACE } from '../../config/frontMatter';
import { FIT_SIZES, PHOTO_FIT } from '../../config/photoFit';
import type { PhotoElement } from '../../domain/chapterTypes';
import type { ElementRect } from '../../domain/geometry';
import { boxFor, boxRatio, placeBox, shapeNear, type Size } from '../../domain/photoFit';

interface FrameInput {
  presets?: boolean;
  element?: PhotoElement;
  cover: boolean;
  photo?: Size;
  pickedSize: Size | null;
  tileRatio?: number;
}

export function fitFrame({ presets, element, cover, photo, pickedSize, tileRatio }: FrameInput): { box: ElementRect | undefined; frameRatio: number } {
  const automatic = presets ? boxFor(photo ? shapeNear(photo.w / photo.h) : 'landscape', 'medium') : element;
  const size = pickedSize ?? automatic;
  const box = element && size ? placeBox({ x: element.x, y: element.y, w: element.w, h: element.h }, { w: size.w, h: size.h }) : undefined;
  const frameRatio = box ? boxRatio(box) : cover ? COVER_FACE.windowRatio : (tileRatio ?? PHOTO_FIT.tileFallbackRatio);
  return { box, frameRatio };
}

export const printedWidthPct = (box: ElementRect | undefined, cover: boolean): number => box?.w ?? (cover ? PHOTO_FIT.coverWindowPct : PHOTO_FIT.textWidthPct * FIT_SIZES[0].share);
