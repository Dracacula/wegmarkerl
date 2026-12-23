import type { TFunction } from 'i18next';
import type { JournalTripDto } from '@/lib/types';
import type { JournalDocumentV2, JournalPageDocV2 } from '../domain/chapterTypes';
import { removedDays, restoreDayPage } from '../domain/pageOps';
import type { RestorableDay } from './PageAddButtons';

export function pageFlagTitle(page: JournalPageDocV2, t: TFunction): string {
  if (page.kind === 'day') return t('book.page.day', { number: page.dayNumber ?? '' });
  return page.kind === 'opener' ? t('book.pages.opener') : t('book.pages.custom');
}

function dayName(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string | null {
  const title = trip.days?.find((day) => day.dayId === page.dayId)?.title.trim();
  return title && title !== t('book.page.day', { number: page.dayNumber ?? '' }) ? title : null;
}

export function pageHeading(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string {
  if (page.kind === 'opener') return trip.title;
  if (page.kind === 'custom') return t('book.pages.custom');
  const name = dayName(page, trip, t);
  return name ? t('book.pages.dayHeading', { number: page.dayNumber ?? '', title: name }) : pageFlagTitle(page, t);
}

export function pageTargetTitle(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string {
  if (page.kind === 'opener') return trip.title;
  if (page.kind === 'custom') return t('book.design.move.custom');
  const day = (trip.days ?? []).find((d) => d.dayId === page.dayId);
  return day?.title.trim() || t('book.page.day', { number: page.dayNumber ?? day?.dayNumber ?? '' });
}

export function pageDialogLabel(page: JournalPageDocV2, trip: JournalTripDto, t: TFunction): string {
  const name = page.kind === 'day' ? dayName(page, trip, t) : null;
  return name ? t('book.pages.dayIn', { number: page.dayNumber ?? '', title: name }) : pageFlagTitle(page, t);
}

/** The removed days, each with the page it would come back after. */
export function restorableDays(doc: JournalDocumentV2, trip: JournalTripDto, t: TFunction): RestorableDay[] {
  const days = trip.days ?? [];
  return removedDays(doc, days).map((day) => {
    const placed = restoreDayPage(doc, day.dayId, days);
    const at = placed.pages.findIndex((page) => page.kind === 'day' && page.dayId === day.dayId);
    const before: JournalPageDocV2 | undefined = at > 0 ? placed.pages[at - 1] : undefined;
    return {
      dayId: day.dayId,
      label: pageHeading({ id: '', kind: 'day', dayId: day.dayId, dayNumber: day.dayNumber, arrangedBy: 'auto', elements: [] }, trip, t),
      after: before ? pageFlagTitle(before, t) : null,
    };
  });
}
