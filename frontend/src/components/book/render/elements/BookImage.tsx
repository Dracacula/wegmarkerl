import { useState, type ImgHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { useFailedImages } from '../FailedImages';
import { HatchedPlaceholder } from './HatchedPlaceholder';

export function BookImage({ src, onError, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const { t } = useTranslation();
  const failed = useFailedImages();
  const [failedSrc, setFailedSrc] = useState<string | undefined>();

  if (failed ? src !== undefined && failed.has(src) : failedSrc !== undefined && failedSrc === src) {
    return <HatchedPlaceholder testId="book-image-missing" kind="missing" label={t('book.page.photoMissing')} />;
  }

  return (
    <img
      {...rest}
      src={src}
      onError={(event) => {
        setFailedSrc(src ?? '');
        if (src) failed?.mark(src);
        onError?.(event);
      }}
    />
  );
}
