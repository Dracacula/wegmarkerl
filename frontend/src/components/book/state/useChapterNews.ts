import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalResponseDto, JournalTripDto } from '@/lib/types';
import { SYNC_CONFIG } from '../config/sync';
import type { UseBookResult } from './useBook';

/** While a shared chapter is open and visible, asks for what others changed in it. */
export function useChapterNews(trip: JournalTripDto | undefined, chapterOf: UseBookResult['chapter']): void {
  const queryClient = useQueryClient();
  const open = trip?.activeChapter?.isShared ? { tripId: trip.tripId, chapterId: trip.activeChapter.id } : null;

  const failures = useRef(0);

  const { error } = useQuery({
    queryKey: ['chapterNews', open?.tripId, open?.chapterId],
    enabled: open !== null,
    queryFn: async () => {
      const { tripId, chapterId } = open!;
      const known = chapterOf(tripId)?.getRevision();
      failures.current++;
      const latest = known === undefined ? null : await api.atlas.journalChapterNews(tripId, chapterId, known);
      failures.current = 0;
      if (latest) {
        queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (current) =>
          current
            ? { ...current, trips: current.trips.map((t) => (t.tripId === tripId && t.activeChapter?.id === chapterId ? { ...t, activeChapter: latest } : t)) }
            : current
        );
      }
      return latest?.revision ?? null;
    },
    refetchInterval: () => Math.min(SYNC_CONFIG.newsMs * 2 ** failures.current, SYNC_CONFIG.newsMaxMs),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const gone = error instanceof ApiError && error.status === 404;
  useEffect(() => {
    if (gone) void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
  }, [gone, queryClient]);
}
