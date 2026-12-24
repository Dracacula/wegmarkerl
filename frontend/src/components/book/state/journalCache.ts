import type { JournalChapterDto, JournalResponseDto } from '@/lib/types';

/** Only while the trip still shows that chapter: one that was swapped out must not come back. */
export const withChapter = (tripId: string, chapterId: string, chapter: JournalChapterDto) => (current: JournalResponseDto | undefined): JournalResponseDto | undefined =>
  current && { ...current, trips: current.trips.map((t) => (t.tripId === tripId && t.activeChapter?.id === chapterId ? { ...t, activeChapter: chapter } : t)) };
