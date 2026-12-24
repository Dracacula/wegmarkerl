import { useEffect, useRef } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { copyWaits } from '../../domain/chapterSharing';

/** Someone removed or cut off while designing lands in reading mode. */
export function useLeaveDesign(trip: JournalTripDto | undefined, design: boolean, setMode: (design: boolean) => void) {
  const before = useRef<{ tripId?: string; waits: boolean }>({ waits: false });
  const tripId = trip?.tripId;
  const waits = copyWaits(trip);
  useEffect(() => {
    const last = before.current;
    before.current = { tripId, waits };
    if (design && waits && !last.waits && last.tripId === tripId) setMode(false);
  }, [tripId, waits, design, setMode]);
}
