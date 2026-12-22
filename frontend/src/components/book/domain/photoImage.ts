import { api, type PhotoSize } from '@/lib/api';
import type { LightboxImage } from '../render/BookActionsContext';

/** One photo as a page shows it: the small version on the paper, the original for the large view. */
export function photoImage(attachmentId: string, label: string, size: PhotoSize, shareToken?: string): Required<LightboxImage> {
  return { url: api.attachments.url(attachmentId, shareToken), preview: api.attachments.url(attachmentId, shareToken, size), label };
}
