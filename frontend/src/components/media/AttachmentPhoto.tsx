import { api, PHOTO_EDGE, type PhotoSize } from '@/lib/api';

/** Stands for "larger than the page size": the real width of an original is not known here. */
const ORIGINAL_EDGE = PHOTO_EDGE.page * 2;

interface AttachmentPhotoProps {
  attachmentId: string;
  alt: string;
  /** How wide the photo is shown, as in the `sizes` attribute. The browser picks the smallest version that is sharp there. */
  sizes: string;
  /** For photos that can be wider on screen than the page size. */
  offerOriginal?: boolean;
  shareToken?: string;
  className?: string;
}

/** A photo in the size it is shown in. The server sends the original where it cannot make a smaller version. */
export function AttachmentPhoto({ attachmentId, alt, sizes, offerOriginal = false, shareToken, className }: AttachmentPhotoProps) {
  const version = (size?: PhotoSize) => api.attachments.url(attachmentId, shareToken, size);
  const versions = [
    `${version('thumb')} ${PHOTO_EDGE.thumb}w`,
    `${version('page')} ${PHOTO_EDGE.page}w`,
    ...(offerOriginal ? [`${version()} ${ORIGINAL_EDGE}w`] : []),
  ];
  return (
    <img
      loading="lazy"
      decoding="async"
      sizes={sizes}
      srcSet={versions.join(', ')}
      src={version('thumb')}
      alt={alt}
      className={className}
    />
  );
}
