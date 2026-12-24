import type { TFunction } from 'i18next';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { SHORT_DAY_FORMAT } from '../pageDates';

const momentOf = (chapter: JournalArchivedChapterDto) => new Date(chapter.isUntakenCopy ? chapter.createdAt : chapter.archivedAt);

/** Chapters of one trip from the same day also get their time, so `siblings` tells them apart. */
export function archiveLabel(t: TFunction, locale: string, chapter: JournalArchivedChapterDto, siblings: readonly JournalArchivedChapterDto[] = [], short = false): string {
  const moment = momentOf(chapter);
  const sameDay = siblings.some((other) => other.chapterId !== chapter.chapterId && other.tripId === chapter.tripId && momentOf(other).toDateString() === moment.toDateString());
  const date = new Intl.DateTimeFormat(locale, sameDay ? { ...SHORT_DAY_FORMAT, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : SHORT_DAY_FORMAT).format(moment);
  if (chapter.isUntakenCopy) return t('book.archive.copyFrom', { date });
  return t(short ? 'book.archive.yoursUntil' : 'book.archive.yourChapterUntil', { date });
}
