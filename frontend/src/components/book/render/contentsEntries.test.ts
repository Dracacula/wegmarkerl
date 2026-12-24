import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { ContentsRow } from '../domain/bookSequence';
import { contentsEntry } from './contentsEntries';

const day = (leafKey: string) => ({ leafKey, pageIndex: 0, number: 3, upcoming: false });
const row = { leafKey: 'op', tripId: 't', number: 2, titleOverride: '  ', planned: false, hidden: false, dayCount: 2, days: [day('d1'), day('d2')] } as unknown as ContentsRow;
const trip = { tripId: 't', title: 'Trip', startDate: null, days: [] } as unknown as JournalTripDto;
const context = { book: defaultBookDocument(), tripIds: ['t'], today: '2026-06-15', locale: 'en' };

describe('contentsEntry', () => {
  it('falls back to the trip title for a blank override and lists only the days that fit', () => {
    const entry = contentsEntry(row, trip, { shown: 1, more: 1 }, context);
    expect(entry).toMatchObject({ title: 'Trip', open: true, dayTotal: 2, more: 1, pageNumber: 2 });
    expect(entry.days).toEqual([expect.objectContaining({ leafKey: 'd1', dayNumber: null, pageNumber: 3, isToday: false })]);
  });
});
