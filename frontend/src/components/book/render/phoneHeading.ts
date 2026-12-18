import type { TFunction } from 'i18next';
import type { JournalTripDto } from '@/lib/types';
import { dayPosition } from '../domain/bookNavigation';
import type { FillMode, JournalPageDocV2 } from '../domain/chapterTypes';
import { pageHeading } from '../edit/pageLabels';

interface Inputs {
  design: boolean;
  page: JournalPageDocV2 | undefined;
  number: number | null;
  fillMode: FillMode;
  trip: JournalTripDto | undefined;
  today: string;
  fallback: { title: string; subtitle?: string };
  t: TFunction;
}

export function phoneHeading({ design, page, number, fillMode, trip, today, fallback, t }: Inputs): { title: string; subtitle?: string } {
  if (!page || !trip) return fallback;
  if (design) {
    return {
      title: pageHeading(page, trip, t),
      subtitle:
        page.arrangedBy === 'user'
          ? t('book.pages.subtitleUser', { page: number ?? '' })
          : t('book.pages.subtitleMode', { page: number ?? '', mode: t(`book.fill.modes.${fillMode}.name`) }),
    };
  }
  const position = page.kind === 'day' ? dayPosition(trip, page.dayId, today) : null;
  if (!position) return fallback;
  return { title: fallback.title, subtitle: t(position.today ? 'book.nav.dayOfToday' : 'book.nav.dayOf', { day: position.day, total: position.total }) };
}
