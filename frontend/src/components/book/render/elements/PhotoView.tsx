import { useTranslation } from 'react-i18next';
import type { PhotoElement } from '../../domain/chapterDocument';
import { fitImageStyle } from '../../domain/photoFit';
import { photoImage } from '../../domain/photoImage';
import { BookImage } from './BookImage';
import { LightboxTrigger } from './ActionTriggers';
import { HatchedPlaceholder } from './HatchedPlaceholder';
import { CAPTION_STYLE, hasCaptionLine, PhotoFrame } from './PhotoFrame';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';

export function PhotoView(props: ElementViewProps<PhotoElement>) {
  const { element, shareToken, onPatch, mode } = props;
  const { t } = useTranslation();
  const editable = canEditInPlace(props);
  const patch = patcherFor<PhotoElement>('photo', onPatch);

  if (!element.attachmentId) {
    return <HatchedPlaceholder testId={`book-photo-${element.id}`} kind="empty" label={t('book.page.photoHere')} />;
  }

  const photo = photoImage(element.attachmentId, element.caption ?? '', 'page', shareToken);
  const caption = editable ? (
    <input
      type="text"
      value={element.caption ?? ''}
      onChange={(e) => patch({ caption: e.target.value })}
      onPointerDown={(e) => e.stopPropagation()}
      placeholder={t('book.elements.captionPlaceholder')}
      maxLength={120}
      className="w-full border-0 bg-transparent text-center text-[var(--book-print-ink)] outline-none placeholder:text-[var(--book-ink-3)]/50"
      style={CAPTION_STYLE}
    />
  ) : (
    <p className="truncate text-center text-[var(--book-print-ink)]" style={CAPTION_STYLE}>
      {element.caption}
    </p>
  );

  return (
    <PhotoFrame data-testid={`book-photo-${element.id}`} frame={element.frame} caption={hasCaptionLine(element, editable) ? caption : undefined}>
      <LightboxTrigger images={[photo]} index={0} mode={mode}>
        <BookImage
          src={photo.preview}
          alt={element.caption ?? ''}
          className="block h-full w-full object-cover"
          style={fitImageStyle(element.fit)}
          draggable={false}
        />
      </LightboxTrigger>
    </PhotoFrame>
  );
}
