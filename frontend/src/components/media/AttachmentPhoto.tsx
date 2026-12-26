import { useState } from 'react';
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

/**
 * A photo in the size it is shown in. The server sends the original where it cannot make a smaller version.
 * It limits the longer edge, so a portrait photo is narrower than the widths say. That is known once the first
 * version is there, and the browser then picks a larger one if it needs to.
 */
export function AttachmentPhoto({ attachmentId, alt, sizes, offerOriginal = false, shareToken, className }: AttachmentPhotoProps) {
  const [portrait, setPortrait] = useState<{ id: string; ratio: number }>();
  const ratio = portrait?.id === attachmentId ? portrait.ratio : 1;
  const width = (edge: number) => `${Math.round(edge * ratio)}w`;
  const version = (size?: PhotoSize) => api.attachments.url(attachmentId, shareToken, size);
  const versions = [
    `${version('thumb')} ${width(PHOTO_EDGE.thumb)}`,
    `${version('page')} ${width(PHOTO_EDGE.page)}`,
    ...(offerOriginal ? [`${version()} ${width(ORIGINAL_EDGE)}`] : []),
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
      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
        if (ratio === 1 && naturalWidth < naturalHeight) setPortrait({ id: attachmentId, ratio: naturalWidth / naturalHeight });
      }}
    />
  );
}
