import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { GalleryElement } from '../../domain/chapterDocument';
import { fitImageStyle, type PhotoFit } from '../../domain/photoFit';
import { galleryPhotos } from '../../domain/galleryPhotos';
import { FIT_TILE_ATTR } from '../../config/photoFit';
import { useBookActions, type LightboxImage } from '../BookActionsContext';
import type { StageMode } from '../PageRenderContext';
import { useIsUpcoming } from '../useIsUpcoming';
import { HatchedPlaceholder } from './HatchedPlaceholder';
import { photoImage } from '../../domain/photoImage';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';
import type { ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

const FRAME_CLASS =
  'relative overflow-hidden rounded-[2px] border border-[var(--book-rule)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]';

interface GalleryImageProps {
  group: readonly Required<LightboxImage>[];
  index: number;
  mode: StageMode;
  photoId: string;
  fit: PhotoFit | undefined;
}

function GalleryImage({ group, index, mode, photoId, fit }: GalleryImageProps) {
  const actions = useBookActions();
  const pressedSelected = useRef(false);
  const designing = mode === 'design' && actions?.fitPhoto !== undefined;
  return (
    <div
      {...{ [FIT_TILE_ATTR]: photoId }}
      className="h-full w-full overflow-hidden"
      onPointerDown={designing ? (e) => { pressedSelected.current = e.currentTarget.closest('[data-element-id]')?.getAttribute('data-selected') === 'true'; } : undefined}
      onClick={designing ? () => { if (pressedSelected.current) actions.fitPhoto!(photoId); } : undefined}
    >
      <LightboxTrigger images={group} index={index} mode={mode}>
        <BookImage
          src={group[index].preview}
          alt={group[index].label}
          className="block h-full w-full object-cover"
          style={fitImageStyle(fit)}
          draggable={false}
        />
      </LightboxTrigger>
    </div>
  );
}

function SprocketRow() {
  return (
    <div className="flex justify-between px-1 opacity-55">
      {Array.from({ length: 8 }, (_, i) => (
        <span
          key={i}
          className="rounded-[1px] bg-[#EFE9DC]"
          style={{ height: 'calc(0.9 * var(--ju))', width: 'calc(1.5 * var(--ju))' }}
        />
      ))}
    </div>
  );
}

export function GalleryView({ element, trip, today, mode, shareToken }: ElementViewProps<GalleryElement>) {
  const { t } = useTranslation();
  const upcoming = useIsUpcoming(trip, today, element.dayId, element.dayNumber);
  const { scope, dayId, dayNumber, fits } = element;
  const layout = element.layout ?? ELEMENT_DEFAULTS.gallery.layout;
  const visible = useMemo(() => galleryPhotos(trip, { scope, dayId, dayNumber, layout }), [trip, scope, dayId, dayNumber, layout]);

  const group = visible.map((img) => photoImage(img.id, img.label, visible.length === 1 || (fits?.[img.id]?.zoom ?? 1) > 1 ? 'page' : 'thumb', shareToken));

  if (upcoming) {
    return (
      <HatchedPlaceholder
        testId={`book-gallery-${element.id}`}
        kind="upcoming"
        label={t('book.page.photosLand')}
      />
    );
  }

  if (visible.length === 0) {
    return (
      <div
        data-testid={`book-gallery-${element.id}`}
        className="flex h-full w-full items-center justify-center rounded-[calc(1.0*var(--ju))] border border-dashed border-[var(--book-rule-strong)] p-2 text-center"
      >
        <span className="font-serif italic text-[var(--book-ink-3)]" style={{ fontSize: pageType(1.9) }}>
          {t('book.elements.emptyGallery')}
        </span>
      </div>
    );
  }

  if (layout === 'filmstrip') {
    return (
      <div
        data-testid={`book-gallery-${element.id}`}
        data-gallery-layout="filmstrip"
        className="flex h-full w-full flex-col justify-between rounded-[3px] border border-[#3B362E] bg-[#1E1C19] shadow-[var(--book-shadow-photo)]"
        style={{ padding: 'calc(1.1 * var(--ju))', gap: 'calc(0.8 * var(--ju))' }}
      >
        <SprocketRow />
        <div className="grid min-h-0 flex-1 grid-cols-3" style={{ gap: 'calc(1.0 * var(--ju))' }}>
          {visible.map((img, position) => (
            <div key={img.id} className="overflow-hidden rounded-[1px] bg-black">
              <GalleryImage group={group} index={position} mode={mode} photoId={img.id} fit={fits?.[img.id]} />
            </div>
          ))}
        </div>
        <SprocketRow />
      </div>
    );
  }

  if (layout === 'collage' && visible.length >= 2) {
    return (
      <div
        data-testid={`book-gallery-${element.id}`}
        data-gallery-layout="collage"
        className="grid h-full w-full grid-cols-5 grid-rows-2"
        style={{ gap: 'calc(1.0 * var(--ju))' }}
      >
        {visible.map((img, idx) => (
          <div
            key={img.id}
            className={cn(FRAME_CLASS, idx === 0 ? 'col-span-3 row-span-2' : 'col-span-2 row-span-1')}
            style={{ padding: 'calc(0.6 * var(--ju))' }}
          >
            <GalleryImage group={group} index={idx} mode={mode} photoId={img.id} fit={fits?.[img.id]} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      data-testid={`book-gallery-${element.id}`}
      data-gallery-layout="grid"
      className={cn('grid h-full w-full', visible.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}
      style={{ gap: 'calc(1.2 * var(--ju))' }}
    >
      {visible.map((img, position) => (
        <div key={img.id} className={FRAME_CLASS} style={{ padding: 'calc(0.7 * var(--ju))' }}>
          <GalleryImage group={group} index={position} mode={mode} photoId={img.id} fit={fits?.[img.id]} />
        </div>
      ))}
    </div>
  );
}
