import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { JournalImageDto } from '@/lib/types';
import type { GalleryElement } from '../../domain/chapterDocument';
import { imagesForScope } from '../../domain/dayScope';
import { PAGE_CHROME } from '../../config/pageChrome';
import type { LightboxImage } from '../BookActionsContext';
import type { StageMode } from '../PageRenderContext';
import { useIsUpcoming } from '../useIsUpcoming';
import { HatchedPlaceholder } from './HatchedPlaceholder';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';
import type { ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';

const FRAME_CLASS =
  'relative overflow-hidden rounded-[2px] border border-[var(--book-rule)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]';

interface GalleryImageProps {
  image: JournalImageDto;
  group: readonly LightboxImage[];
  index: number;
  mode: StageMode;
  shareToken?: string;
}

function GalleryImage({ image, group, index, mode, shareToken }: GalleryImageProps) {
  return (
    <LightboxTrigger images={group} index={index} mode={mode}>
      <BookImage
        src={api.attachments.url(image.id, shareToken)}
        alt={image.label}
        className="block h-full w-full object-cover"
        draggable={false}
        loading="lazy"
      />
    </LightboxTrigger>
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
  const images = useMemo(
    () => imagesForScope(trip, element.scope, element.dayId, element.dayNumber),
    [trip, element.scope, element.dayId, element.dayNumber]
  );
  const layout = element.layout ?? 'grid';
  const visible = images.slice(
    0,
    layout === 'filmstrip' ? PAGE_CHROME.maxFilmstripImages : PAGE_CHROME.maxGalleryImages
  );

  const group = visible.map((img) => ({ url: api.attachments.url(img.id, shareToken), label: img.label }));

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
              <GalleryImage image={img} group={group} index={position} mode={mode} shareToken={shareToken} />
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
            <GalleryImage image={img} group={group} index={idx} mode={mode} shareToken={shareToken} />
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
          <GalleryImage image={img} group={group} index={position} mode={mode} shareToken={shareToken} />
        </div>
      ))}
    </div>
  );
}
