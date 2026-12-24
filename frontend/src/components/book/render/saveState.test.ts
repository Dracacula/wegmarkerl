import { describe, expect, it } from 'vitest';
import type { RevisionedStatus } from '../state/revisionedDocumentController';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { saveState, syncEntries } from './saveState';

const trips = [
  { tripId: 'a', title: 'Alps' },
  { tripId: 'b', title: 'Baltic' },
];

describe('syncEntries', () => {
  it('lists each visible chapter once, then the book document', () => {
    expect(syncEntries(['a', 'a', 'b', 'gone'], trips, 'Journal')).toEqual([
      { tripId: 'a', title: 'Alps' },
      { tripId: 'b', title: 'Baltic' },
      { tripId: BOOK_SCOPE_ID, title: 'Journal' },
    ]);
  });

  it('still watches the book document on a cover or contents page, where no chapter is visible', () => {
    expect(syncEntries([], trips, 'Journal')).toEqual([{ tripId: BOOK_SCOPE_ID, title: 'Journal' }]);
  });

  it('turns a conflict or a failed save of the book document into a failing header state', () => {
    const book = (status: RevisionedStatus) => ({ chapter: (id: string) => (id === BOOK_SCOPE_ID ? { status } : { status: 'saved' }) }) as never;
    const ids = syncEntries(['a'], trips, 'Journal').map((entry) => entry.tripId);
    expect(saveState(book('conflict'), ids)).toBe('failing');
    expect(saveState(book('error'), ids)).toBe('failing');
    expect(saveState(book('saving'), ids)).toBe('saving');
    expect(saveState(book('saved'), ids)).toBe('saved');
  });
});
