import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useBookActions, type LightboxImage } from '../BookActionsContext';
import { useFailedImages } from '../FailedImages';
import type { StageMode } from '../PageRenderContext';

const TRIGGER_CLASS =
  'block h-full w-full border-0 bg-transparent p-0 text-inherit outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** A reader's photo opens full size; while designing, a click belongs to the element. */
export function LightboxTrigger({
  images,
  index,
  mode,
  children,
}: {
  images: readonly LightboxImage[];
  index: number;
  mode: StageMode;
  children: ReactNode;
}) {
  const actions = useBookActions();
  const { t } = useTranslation();
  const failed = useFailedImages();
  const hasFailed = ({ url, preview }: LightboxImage) => failed !== null && (failed.has(url) || (preview !== undefined && failed.has(preview)));
  const current = images[index];
  if (!actions || mode === 'design' || (current && hasFailed(current))) return <>{children}</>;
  const label = images[index]?.label.trim();
  return (
    <button
      type="button"
      data-turn-through="true"
      className={cn(TRIGGER_CLASS, 'cursor-zoom-in')}
      aria-label={label ? t('book.lightbox.openNamed', { label }) : t('book.lightbox.open')}
      onClick={(event) => {
        const shown = images.filter((image) => !hasFailed(image));
        actions.openLightbox(shown, shown.indexOf(images[index]), event.currentTarget);
      }}
    >
      {children}
    </button>
  );
}

/** Only the owner's own read view can leave for the Atlas: a share link provides no `openCountry`. */
export function CountryTrigger({
  code,
  name,
  mode,
  labelKey = 'book.stamp.openInAtlas',
  children,
}: {
  code: string;
  name: string;
  mode: StageMode;
  labelKey?: string;
  children: ReactNode;
}) {
  const actions = useBookActions();
  const { t } = useTranslation();
  const open = actions?.openCountry;
  if (!open || mode !== 'read') return <>{children}</>;
  return (
    <button
      type="button"
      data-drag-turns="true"
      className={cn(TRIGGER_CLASS, 'cursor-pointer')}
      aria-label={t(labelKey, { country: name })}
      onClick={() => open(code)}
    >
      {children}
    </button>
  );
}
