import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalPeopleDto, JournalPersonAction, JournalPersonDto } from '@/lib/types';
import { journalPeopleKey } from '../config/membership';
import { SYNC_CONFIG } from '../config/sync';

export type PersonOutcome = 'ok' | 'failed' | 'changed';

export interface ChapterPeople {
  people: readonly JournalPersonDto[] | undefined;
  isError: boolean;
  reload(): void;
  act(userId: string, action: JournalPersonAction): Promise<PersonOutcome>;
}

export function useChapterPeople(tripId: string, enabled: boolean): ChapterPeople {
  const queryClient = useQueryClient();
  const queryKey = journalPeopleKey(tripId);
  const { data, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => api.atlas.journalPeople(tripId),
    enabled: enabled && tripId !== '',
    refetchOnMount: 'always',
    refetchInterval: SYNC_CONFIG.newsMs,
  });

  const together = data?.people.filter((person) => person.inSharedChapter).map((person) => person.userId).join();
  useEffect(() => {
    if (together !== undefined) void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
  }, [queryClient, together]);

  const act = useCallback(
    async (userId: string, action: JournalPersonAction): Promise<PersonOutcome> => {
      const show = (next: JournalPeopleDto) => {
        queryClient.setQueryData(journalPeopleKey(tripId), next);
        void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
      };
      try {
        show(await api.atlas.updateJournalPerson(tripId, userId, action));
        return 'ok';
      } catch (err) {
        const latest = err instanceof ApiError ? err.latestPeople : undefined;
        if (!latest) return 'failed';
        show(latest);
        return 'changed';
      }
    },
    [queryClient, tripId]
  );

  return { people: data?.people, isError, reload: () => void refetch(), act };
}
