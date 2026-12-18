import type { JournalElementType } from '../domain/chapterTypes';

/** What a reader put on a page by hand; the rest is drawn from the trip and comes back with it. */
export const USER_ADDED_TYPES = ['note', 'quote', 'sticker', 'checklist', 'divider', 'ticket', 'location-pin'] as const satisfies readonly JournalElementType[];

export type UserAddedType = (typeof USER_ADDED_TYPES)[number];
