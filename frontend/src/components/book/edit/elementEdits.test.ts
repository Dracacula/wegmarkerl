import { expect, it } from 'vitest';
import { CHAPTER_LIMITS } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterTypes';
import { duplicateOf, fitRequest, moveTargets } from './elementEdits';

const quote = { id: 'e', type: 'quote', text: 'q', x: 10, y: 10, w: 30, h: 20, rotation: 0, zIndex: 3, slotId: 's' } as JournalElement;
const page = (elements: JournalElement[], id = 'p') => ({ id, kind: 'custom', arrangedBy: 'auto', elements }) as JournalPageDocV2;

it('a duplicate lies free on top, and a full page takes none', () => {
  const copy = duplicateOf(quote, page([quote]))!;
  expect(copy).toMatchObject({ zIndex: 4, type: 'quote' });
  expect(copy.id).not.toBe('e');
  expect('slotId' in copy).toBe(false);
  expect(duplicateOf(quote, page(Array(CHAPTER_LIMITS.elementsPerPage).fill(quote)))).toBeNull();
});

it('offers no fit for an element without a picture', () => {
  expect(fitRequest(quote, () => undefined, undefined, () => {})).toBeNull();
});

it('numbers move targets from the leaves of their own trip', () => {
  const leaves = [{ tripId: 'other', pageIndex: 0, number: 9 }, { tripId: 't', pageIndex: 1, number: 4 }] as BookLeaf[];
  expect(moveTargets([page([], 'a'), page([], 'b')], leaves, 't').map((target) => target.number)).toEqual([null, 4]);
});
