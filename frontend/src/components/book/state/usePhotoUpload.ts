import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import i18n from '@/i18n';
import { api } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { AttachmentDto } from '@/lib/types';

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function usePhotoUpload() {
  const queryClient = useQueryClient();
  return useCallback(
    async (tripId: string, file: File): Promise<AttachmentDto> => {
      if (!file.type.startsWith('image/')) throw new Error(i18n.t('book.sync.notImage'));
      const uploaded = await api.attachments.upload(tripId, {
        ownerType: 'Trip',
        ownerId: tripId,
        kind: 'Image',
        label: stripExtension(file.name) || i18n.t('book.sync.photoLabel'),
        file,
      });
      await queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
      return uploaded;
    },
    [queryClient]
  );
}
