import type { JournalElementType } from '../domain/chapterTypes';

export const USER_ADDED_TYPES = ['note', 'quote', 'sticker', 'checklist', 'divider', 'ticket', 'location-pin'] as const satisfies readonly JournalElementType[];

export type UserAddedType = (typeof USER_ADDED_TYPES)[number];
