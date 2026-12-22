import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { JournalChapterStateDto, JournalResponseDto } from '@/lib/types';
import { shareLinksKey } from '../config/sharing';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { isFailed } from './revisionedDocumentController';
import type { UseBookResult } from './useBook';

export type MembershipOutcome = 'ok' | 'unsaved' | 'failed';

/** Changing sharing or membership swaps the chapter the book shows, so what is pending is saved first and the new chapter goes straight into the book. */
export function useChapterMembership(chapterOf: UseBookResult['chapter']) {
  const queryClient = useQueryClient();

  const apply = useCallback(
    async (tripId: string, change: () => Promise<JournalChapterStateDto>): Promise<MembershipOutcome> => {
      const current = chapterOf(tripId);
      if (current) {
        await current.flush();
        const status = chapterOf(tripId)?.status;
        if (isFailed(status)) return 'unsaved';
      }
      let next: JournalChapterStateDto;
      try {
        next = await change();
      } catch {
        return 'failed';
      }
      queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (data) =>
        data
          ? {
              ...data,
              trips: data.trips.map((trip) =>
                trip.tripId === tripId
                  ? { ...trip, sharedJournalEnabled: next.sharedJournalEnabled, useSharedJournal: next.useSharedJournal, activeChapter: next.activeChapter }
                  : trip
              ),
            }
          : data
      );
      void queryClient.invalidateQueries({ queryKey: shareLinksKey(tripId) });
      void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
      return 'ok';
    },
    [chapterOf, queryClient]
  );

  return {
    setSharedEnabled: (tripId: string, sharedJournalEnabled: boolean) => apply(tripId, () => api.atlas.updateJournalSettings(tripId, { sharedJournalEnabled })),
    chooseMembership: (tripId: string, useSharedJournal: boolean) => apply(tripId, () => api.atlas.updateJournalMembership(tripId, { useSharedJournal })),
  };
}
