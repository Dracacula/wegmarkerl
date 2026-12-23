import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalArchivedChapterDto, JournalChapterDto } from '@/lib/types';
import { archivedChapterKey, JOURNAL_ARCHIVE_KEY } from '../config/membership';
import { shareLinksKey } from '../config/sharing';

export interface JournalArchive {
  chapters: readonly JournalArchivedChapterDto[] | undefined;
  isError: boolean;
  reload(): void;
  /** False when it could not be deleted. */
  remove(chapter: JournalArchivedChapterDto): Promise<boolean>;
}

/** The archive of all trips, or of one. */
export function useJournalArchive({ enabled, tripId }: { enabled: boolean; tripId?: string }): JournalArchive {
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: JOURNAL_ARCHIVE_KEY,
    queryFn: () => api.atlas.journalArchive(),
    enabled,
    refetchOnMount: 'always',
  });

  const remove = useCallback(
    async ({ tripId: ofTrip, chapterId }: JournalArchivedChapterDto) => {
      try {
        await api.atlas.deleteArchivedJournalChapter(ofTrip, chapterId);
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 404) return false;
      }
      queryClient.setQueryData<JournalArchivedChapterDto[]>(JOURNAL_ARCHIVE_KEY, (current) => current?.filter((c) => c.chapterId !== chapterId));
      for (const queryKey of [shareLinksKey(ofTrip), JOURNAL_QUERY_KEY]) void queryClient.invalidateQueries({ queryKey });
      return true;
    },
    [queryClient]
  );

  return {
    chapters: tripId === undefined ? data : data?.filter((chapter) => chapter.tripId === tripId),
    isError,
    reload: () => void refetch(),
    remove,
  };
}

export function useArchivedChapter(chapter: Pick<JournalArchivedChapterDto, 'tripId' | 'chapterId'> | null) {
  return useQuery<JournalChapterDto>({
    queryKey: archivedChapterKey(chapter?.chapterId ?? ''),
    queryFn: () => api.atlas.archivedJournalChapter(chapter!.tripId, chapter!.chapterId),
    enabled: chapter !== null,
  });
}
