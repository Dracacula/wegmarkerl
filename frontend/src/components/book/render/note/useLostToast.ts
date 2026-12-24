import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/components/ui';
import type { JournalTripDto } from '@/lib/types';
import { LOST_TOAST_MS } from './config';
import { noteOf } from './noteModel';

/** `LostNotice` tells it where a copy waits. Elsewhere the page has no place for it. */
export function useLostToast(lostEditsIn: string | null, trips: readonly JournalTripDto[]): void {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const tell = useRef<(tripId: string) => void>(() => {});
  tell.current = (tripId) => {
    const trip = trips.find((candidate) => candidate.tripId === tripId);
    if (trip && !noteOf(trip, 'opener')) pushToast({ title: t('book.note.lost'), description: trip.title, tone: 'danger', durationMs: LOST_TOAST_MS });
  };
  useEffect(() => {
    if (lostEditsIn) tell.current(lostEditsIn);
  }, [lostEditsIn]);
}
