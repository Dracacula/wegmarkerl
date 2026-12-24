import { useCallback, useMemo, type RefObject } from 'react';
import type { JournalTripDto } from '@/lib/types';
import type { BookHistory } from './bookHistory';
import { applyQuickAdd, findQuickAddTarget, planQuickAdd, type QuickAddRequest } from './quickAdd';
import type { useChapterControllers } from './useChapterControllers';

export interface QuickAddPayloads {
  note: { text: string; title?: string };
  photo: { attachmentId: string; caption?: string };
}

export interface QuickAddResult {
  tripId: string;
  pageId: string;
  elementId: string;
}

interface QuickAddOptions {
  trips: readonly JournalTripDto[];
  today: string;
  tripsRef: RefObject<readonly JournalTripDto[]>;
  todayRef: RefObject<string>;
  controllers: ReturnType<typeof useChapterControllers>;
  history: BookHistory;
  storeVersion: number;
}

export function useQuickAdd({ trips, today, tripsRef, todayRef, controllers, history, storeVersion }: QuickAddOptions) {
  const { chapters } = controllers;
  const quickAddTarget = useMemo(
    () => findQuickAddTarget({ trips, docs: controllers.docs(), today }),
    [trips, today, controllers.docs, storeVersion]
  );

  const quickAdd = useCallback(
    <K extends keyof QuickAddPayloads>(
      kind: K,
      payload: QuickAddPayloads[K] & { tripId?: string }
    ): QuickAddResult | null => {
      const { tripId, ...fields } = payload;
      const docs = controllers.docs();
      const plan = planQuickAdd({
        trips: tripsRef.current,
        docs,
        today: todayRef.current,
        tripId,
        payload: { kind, ...fields } as unknown as QuickAddRequest,
      });
      if (!plan) return null;
      history.commit('pending');
      chapters.get(plan.tripId)!.update((doc) => applyQuickAdd(doc, plan));
      history.commit('quickAdd');
      return { tripId: plan.tripId, pageId: plan.pageId, elementId: plan.element.id };
    },
    [chapters, controllers.docs, history]
  );

  return { quickAddTarget, quickAdd };
}
