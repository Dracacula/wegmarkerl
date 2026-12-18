import type { TFunction } from 'i18next';
import type { JournalTripDto } from '@/lib/types';
import type { JournalPageDocV2 } from '../domain/chapterTypes';

/** The short name on a page flag: "Day 2", "Opener" or "Page". */
export function pageFlagTitle(page: JournalPageDocV2, t: TFunction): string {
  if (page.kind === 'day') return t('book.page.day', { number: page.dayNumber ?? '' });
  return page.kind === 'opener' ? t('book.pages.opener') : t('book.pages.custom');
}

/** The trip's own name for a day, unless it only repeats "Day N". */
function dayName(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string | null {
  const title = trip.days?.find((day) => day.dayId === page.dayId)?.title.trim();
  return title && title !== t('book.page.day', { number: page.dayNumber ?? '' }) ? title : null;
}

/** Phone header title and restore menu rows: "Day 2, Belém". */
export function pageHeading(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string {
  if (page.kind === 'opener') return trip.title;
  if (page.kind === 'custom') return t('book.pages.custom');
  const name = dayName(page, trip, t);
  return name ? t('book.pages.dayHeading', { number: page.dayNumber ?? '', title: name }) : pageFlagTitle(page, t);
}

/** Delete dialog: "Day 3 in Sintra". */
export function pageDialogLabel(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string {
  const name = page.kind === 'day' ? dayName(page, trip, t) : null;
  return name ? t('book.pages.dayIn', { number: page.dayNumber ?? '', title: name }) : pageFlagTitle(page, t);
}
