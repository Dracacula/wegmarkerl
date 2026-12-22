import { CircleAlert, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui';
import type { ElementRect } from '../../domain/geometry';
import type { UploadStatus } from '../PhotoFitDialog';

interface Props {
  upload?: UploadStatus;
  blurry: boolean;
  box?: ElementRect;
  onRetry?(): void;
}

/** The line under the step: the upload's state first, then a warning about sharpness, else how to move the photo. */
export function FitStatus({ upload, blurry, box, onRetry }: Props) {
  const { t } = useTranslation();
  return (
    <div data-testid="fit-status" className="mt-3 min-h-14 text-[13px] leading-[1.4] text-[var(--ink-muted)] sm:min-h-10">
      {upload === 'failed' ? (
        <div role="alert" className="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] px-3 py-2 text-[var(--danger-ink)]">
          <CircleAlert aria-hidden="true" className="size-4 flex-none" />
          <span className="flex-1">{t('book.photoFit.failed')}</span>
          <Button variant="secondary" size="sm" onClick={onRetry}>{t('book.photoFit.retry')}</Button>
        </div>
      ) : upload === 'busy' ? (
        <div role="status" className="flex items-center gap-2">
          <LoaderCircle aria-hidden="true" className="size-4 flex-none animate-spin motion-reduce:animate-none" />
          {t('book.photoFit.uploadHint')}
        </div>
      ) : blurry ? (
        <div role="status" data-testid="fit-blurry" className="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--walk-accent-soft)] px-3 py-2 text-[var(--warning-ink)]">
          <TriangleAlert aria-hidden="true" className="size-4 flex-none" />
          {t(box ? 'book.photoFit.blurry' : 'book.photoFit.blurryTile')}
        </div>
      ) : (
        <>
          <span className="hidden pointer-coarse:inline">{t('book.photoFit.hintTouch')}</span>
          <span className="pointer-coarse:hidden">{t('book.photoFit.hintMouse')}</span>
        </>
      )}
    </div>
  );
}
