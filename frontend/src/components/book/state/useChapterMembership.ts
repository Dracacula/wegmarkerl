import { useCallback, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { JournalChapterStateDto, JournalMembershipAnswer, JournalResponseDto } from '@/lib/types';
import { JOURNAL_ARCHIVE_KEY, journalPeopleKey } from '../config/membership';
import { shareLinksKey } from '../config/sharing';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { isFailed } from './revisionedDocumentController';
import type { UseBookResult } from './useBook';

/** `changed`: the step no longer fitted, and the screen now shows the current state. */
export type MembershipOutcome = 'ok' | 'unsaved' | 'failed' | 'changed';

export interface ChapterMembership {
  /** The chapter as the book shows it, unsaved edits included. */
  docOf(tripId: string): JournalDocumentV2 | undefined;
  setSharing(tripId: string, enabled: boolean, sharePrivateNote?: boolean): Promise<MembershipOutcome>;
  answer(tripId: string, answer: JournalMembershipAnswer): Promise<MembershipOutcome>;
  takeCopy(tripId: string): Promise<MembershipOutcome>;
}

/** Pending edits must be flushed before the change swaps the chapter. */
export function useChapterMembership(chapterOf: UseBookResult['chapter']): ChapterMembership {
  const queryClient = useQueryClient();

  const show = useCallback(
    (tripId: string, next: JournalChapterStateDto) => {
      queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (data) =>
        data
          ? {
              ...data,
              trips: data.trips.map((trip) =>
                trip.tripId === tripId ? { ...trip, sharing: next.sharing, activeChapter: next.activeChapter } : trip
              ),
            }
          : data
      );
      for (const queryKey of [shareLinksKey(tripId), journalPeopleKey(tripId), JOURNAL_ARCHIVE_KEY, JOURNAL_QUERY_KEY]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    [queryClient]
  );

  const apply = useCallback(
    async (tripId: string, change: () => Promise<JournalChapterStateDto>): Promise<MembershipOutcome> => {
      const current = chapterOf(tripId);
      if (current) {
        await current.flush();
        if (isFailed(chapterOf(tripId)?.status)) return 'unsaved';
      }
      await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
      try {
        show(tripId, await change());
        return 'ok';
      } catch (err) {
        const latest = err instanceof ApiError ? err.latestMembership : undefined;
        if (!latest) return 'failed';
        show(tripId, latest);
        return 'changed';
      }
    },
    [chapterOf, queryClient, show]
  );

  return useMemo(
    () => ({
      docOf: (tripId) => chapterOf(tripId)?.getDoc(),
      setSharing: (tripId, sharedJournalEnabled, sharePrivateNote) => apply(tripId, () => api.atlas.updateJournalSettings(tripId, { sharedJournalEnabled, sharePrivateNote })),
      answer: (tripId, answer) => apply(tripId, () => api.atlas.answerJournalMembership(tripId, answer)),
      takeCopy: (tripId) => apply(tripId, () => api.atlas.takeJournalCopy(tripId)),
    }),
    [apply, chapterOf]
  );
}
