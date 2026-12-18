import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { PhotoElement } from '../../domain/chapterDocument';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';
import { HatchedPlaceholder } from './HatchedPlaceholder';
import { TapeStrip } from './TapeStrip';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';

const DECKLE_EDGE =
  'polygon(1% 0%, 6% 1.2%, 14% 0.2%, 23% 1.4%, 34% 0.3%, 46% 1.3%, 58% 0.2%, 70% 1.4%, 82% 0.3%, 93% 1.2%, 99% 0.2%, 100% 12%, 98.8% 26%, 99.8% 42%, 98.9% 58%, 100% 76%, 99% 98%, 90% 99.6%, 78% 98.5%, 65% 99.8%, 52% 98.7%, 38% 99.7%, 24% 98.5%, 12% 99.6%, 1% 98.4%, 0% 82%, 1.1% 64%, 0.2% 46%, 1.2% 28%, 0.1% 12%)';

export function PhotoView(props: ElementViewProps<PhotoElement>) {
  const { element, shareToken, onPatch, mode } = props;
  const { t } = useTranslation();
  const editable = canEditInPlace(props);
  const patch = patcherFor<PhotoElement>('photo', onPatch);

  if (!element.attachmentId) {
    return <HatchedPlaceholder testId={`book-photo-${element.id}`} kind="empty" label={t('book.page.photoHere')} />;
  }

  const photoUrl = api.attachments.url(element.attachmentId, shareToken);
  const polaroid = element.frame === 'polaroid';
  const taped = element.frame === 'taped';
  const deckle = element.frame === 'deckle';
  const showCaption = element.showCaption !== false;
  const hasCaption = Boolean(element.caption?.trim());
  const captionFont = { fontSize: 'calc(2.9 * var(--ju))', fontFamily: 'var(--font-hand)' };

  return (
    <div
      data-testid={`book-photo-${element.id}`}
      data-photo-frame={element.frame}
      className={cn(
        'relative flex h-full w-full flex-col',
        polaroid &&
          'rounded-[2px] border border-[var(--book-rule)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]',
        taped && 'rounded-[2px] shadow-[var(--book-shadow-photo)]',
        deckle && 'border border-[var(--book-rule-strong)] bg-[var(--book-print)] shadow-[var(--book-shadow-photo)]',
        element.frame === 'clean' && 'overflow-hidden rounded-[calc(0.8*var(--ju))]'
      )}
      style={{
        padding: polaroid
          ? 'calc(1.3 * var(--ju)) calc(1.3 * var(--ju)) calc(2.4 * var(--ju))'
          : deckle
            ? 'calc(1.6 * var(--ju))'
            : undefined,
        clipPath: deckle ? DECKLE_EDGE : undefined,
      }}
    >
      {taped && <TapeStrip className="-top-[5%] left-1/2 z-[2] h-[11%] w-[36%] -translate-x-1/2 -rotate-2" />}
      <div className="min-h-0 flex-1 overflow-hidden bg-[var(--book-paper-warm)]">
        <LightboxTrigger images={[{ url: photoUrl, label: element.caption ?? '' }]} index={0} mode={mode}>
          <BookImage
            src={photoUrl}
            alt={element.caption ?? ''}
            className="block h-full w-full object-cover"
            draggable={false}
            loading="lazy"
          />
        </LightboxTrigger>
      </div>
      {showCaption && (polaroid || deckle || editable || hasCaption) && (
        <div style={{ paddingTop: 'calc(0.9 * var(--ju))', paddingInline: 'calc(0.4 * var(--ju))' }}>
          {editable ? (
            <input
              type="text"
              value={element.caption ?? ''}
              onChange={(e) => patch({ caption: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('book.elements.captionPlaceholder')}
              maxLength={120}
              className="w-full border-0 bg-transparent text-center text-[var(--book-print-ink)] outline-none placeholder:text-[var(--book-ink-3)]/50"
              style={captionFont}
            />
          ) : (
            <p className="truncate text-center text-[var(--book-print-ink)]" style={captionFont}>
              {element.caption}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
