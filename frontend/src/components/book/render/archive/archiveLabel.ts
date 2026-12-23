import type { TFunction } from 'i18next';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { SHORT_DAY_FORMAT } from '../pageDates';

export function archiveLabel(t: TFunction, locale: string, chapter: JournalArchivedChapterDto): string {
  if (chapter.isUntakenCopy) {
    const format = new Intl.DateTimeFormat(locale, { ...SHORT_DAY_FORMAT, hour: '2-digit', minute: '2-digit' });
    return t('book.archive.copyFrom', { date: format.format(new Date(chapter.createdAt)) });
  }
  return t('book.archive.yourChapterUntil', { date: new Intl.DateTimeFormat(locale, SHORT_DAY_FORMAT).format(new Date(chapter.archivedAt)) });
}
