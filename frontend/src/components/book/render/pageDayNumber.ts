import type { JournalTripDto } from '@/lib/types';
import { findDay } from '../domain/dayScope';

export function pageDayNumber(trip: JournalTripDto, page: { dayNumber?: number | null; dayId?: string | null } | undefined): number | null {
  return page?.dayNumber ?? findDay(trip, page?.dayId)?.dayNumber ?? null;
}
