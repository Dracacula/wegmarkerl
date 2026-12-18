import { useState, type ImgHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { HatchedPlaceholder } from './HatchedPlaceholder';

/** A photo on a page. An image that fails to load (deleted, or not readable) leaves a quiet placeholder instead of a broken icon. */
export function BookImage({ src, onError, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const { t } = useTranslation();
  const [failedSrc, setFailedSrc] = useState<string | undefined>();

  if (failedSrc !== undefined && failedSrc === src) {
    return <HatchedPlaceholder testId="book-image-missing" kind="missing" label={t('book.page.photoMissing')} />;
  }

  return (
    <img
      {...rest}
      src={src}
      onError={(event) => {
        setFailedSrc(src ?? '');
        onError?.(event);
      }}
    />
  );
}
