import type { JournalTripDto } from '@/lib/types';
import { isUpcoming } from '../domain/chapterDocument';
import { findDay } from '../domain/dayScope';
import { usePageRender } from './PageRenderContext';

export function useIsUpcoming(
  trip: JournalTripDto,
  today: string,
  dayId?: string | null,
  dayNumber?: number | null
): boolean {
  const page = usePageRender();
  const day = findDay(trip, dayId, dayNumber);
  return day ? isUpcoming(day.date, today) : page.upcoming;
}
