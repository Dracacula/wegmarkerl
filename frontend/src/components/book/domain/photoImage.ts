import { api, type PhotoSize } from '@/lib/api';

export interface LightboxImage {
  /** The original: loaded only when the photo is opened large. */
  url: string;
  /** The version on the page, shown until the original is there. */
  preview?: string;
  label: string;
}

/** One photo as a page shows it: the small version on the paper, the original for the large view. */
export function photoImage(attachmentId: string, label: string, size: PhotoSize, shareToken?: string): Required<LightboxImage> {
  return { url: api.attachments.url(attachmentId, shareToken), preview: api.attachments.url(attachmentId, shareToken, size), label };
}
