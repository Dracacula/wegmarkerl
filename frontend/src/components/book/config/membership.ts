export const ARCHIVE_LIMIT_PER_TRIP = 50;

export const RESCUE = { attempts: 5, retryMs: 1000 } as const;

export const journalPeopleKey = (tripId: string) => ['journal-people', tripId] as const;
export const JOURNAL_ARCHIVE_KEY = ['journal-archive'] as const;
export const archivedChapterKey = (chapterId: string) => ['journal-archive', chapterId] as const;
