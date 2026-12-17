import type { StickerElement } from '../../domain/chapterDocument';
import { StickerGraphic } from './StickerPack';
import type { ElementViewProps } from './viewTypes';

export function StickerView({ element }: ElementViewProps<StickerElement>) {
  return (
    <div className="h-full w-full" data-testid={`book-sticker-${element.id}`}>
      <StickerGraphic stickerId={element.stickerId} colorVariant={element.colorVariant} className="h-full w-full" />
    </div>
  );
}
