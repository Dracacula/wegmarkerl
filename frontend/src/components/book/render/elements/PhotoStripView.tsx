import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { PhotoStripElement } from '../../domain/chapterDocument';
import { useIsUpcoming } from '../useIsUpcoming';
import { photoImage } from '../../domain/photoImage';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

export function PhotoStripView(props: ElementViewProps<PhotoStripElement>) {
  const { element, trip, today, mode, shareToken, onPatch } = props;
  const editable = canEditInPlace(props);
  const upcoming = useIsUpcoming(trip, today);
  const patch = patcherFor<PhotoStripElement>('photo-strip', onPatch);
  const { t } = useTranslation();
  const stripStyle = element.stripStyle ?? ELEMENT_DEFAULTS['photo-strip'].stripStyle;
  const fallbackIds = upcoming ? [] : trip.images.slice(0, 3).map((img) => img.id);
  const resolvedIds =
    element.attachmentIds.length > 0 ? element.attachmentIds.slice(0, 3) : fallbackIds;

  const group = resolvedIds.map((id) => photoImage(id, element.caption ?? '', 'thumb', shareToken));

  const surfaceClass =
    stripStyle === 'dark'
      ? 'bg-[#1D1B18] text-[#EFE9DC] border-[#3B352D]'
      : stripStyle === 'warm'
        ? 'bg-[#F5EBD4] text-[#2F281C] border-[#D8C7A3]'
        : 'bg-[#FAF8F2] text-[#26231D] border-[#DED7C6]';

  return (
    <div
      data-testid={`book-photo-strip-${element.id}`}
      className={cn(
        'w-full h-full rounded-[3px] border shadow-[var(--book-shadow-photo)] flex flex-col overflow-hidden',
        surfaceClass
      )}
      style={{
        padding: 'calc(1.2 * var(--ju))',
        gap: 'calc(1.0 * var(--ju))',
      }}
    >
      <div className="flex-1 min-h-0 grid grid-rows-3 gap-[calc(0.9*var(--ju))]">
        {[0, 1, 2].map((slotIdx) => {
          const attId = resolvedIds[slotIdx];
          if (!attId) {
            return (
              <div
                key={slotIdx}
                className="w-full h-full rounded-[2px] border border-dashed border-current/25 flex items-center justify-center opacity-45"
                style={{ fontSize: pageType(1.4) }}
              >
                {slotIdx + 1}
              </div>
            );
          }
          return (
            <div
              key={`${attId}-${slotIdx}`}
              className="block h-full w-full overflow-hidden rounded-[2px] bg-black/10"
            >
              <LightboxTrigger images={group} index={slotIdx} mode={mode}>
                <BookImage
                  src={group[slotIdx].preview}
                  alt={element.caption ?? ''}
                  className="h-full w-full object-cover"
                  draggable={false}
                />
              </LightboxTrigger>
            </div>
          );
        })}
      </div>

      {editable ? (
        <input
          type="text"
          value={element.caption ?? ''}
          onChange={(e) => patch({ caption: e.target.value })}
          onPointerDown={(e) => e.stopPropagation()}
          placeholder={t('book.elements.captionPlaceholder')}
          maxLength={ELEMENT_LIMITS.titleChars}
          className="w-full bg-transparent border-0 outline-none text-center font-serif italic shrink-0"
          style={{ fontSize: pageType(1.65) }}
        />
      ) : (
        element.caption?.trim() && (
          <div
            className="text-center font-serif italic truncate shrink-0 opacity-85"
            style={{ fontSize: pageType(1.65) }}
          >
            {element.caption}
          </div>
        )
      )}
    </div>
  );
}
