import { api, type PhotoSize } from '@/lib/api';

export interface LightboxImage {
  url: string;
  preview?: string;
  label: string;
}

export function photoImage(attachmentId: string, label: string, size: PhotoSize, shareToken?: string): Required<LightboxImage> {
  return { url: api.attachments.url(attachmentId, shareToken), preview: api.attachments.url(attachmentId, shareToken, size), label };
}
