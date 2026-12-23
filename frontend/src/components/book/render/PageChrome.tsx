import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import { formatVisitDateRange, getCountryName } from '@/components/atlas/atlasMath';
import type { JournalTripDto } from '@/lib/types';
import { OPENER_TITLE, PAGE_CHROME } from '../config/pageChrome';
import { DESCENDER_ROOM } from '../config/pageType';
import { PAGE_HEADER_W, PAGE_W } from '../config/stage';
import { openerHeaderBox } from '../domain/catalog';
import type { JournalPageDocV2 } from '../domain/chapterDocument';
import { findDay } from '../domain/dayScope';
import { formatPageDate, LONG_DAY_FORMAT } from './pageDates';
import { lineClamp } from './lineClamp';
import { SharedWith } from './note/SharedWith';

const ELLIPSIS = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...DESCENDER_ROOM } as const;

export function Folio({ number }: { number: number }) {
  const onRight = number % 2 === 1;
  return (
    <span
      data-testid="book-folio"
      data-book-folio=""
      className="absolute font-numeric text-[var(--book-ink-3)]"
      style={{
        bottom: PAGE_CHROME.folioBottom,
        fontSize: 11.5,
        letterSpacing: '0.06em',
        ...(onRight ? { right: PAGE_CHROME.folioInset } : { left: PAGE_CHROME.folioInset }),
      }}
    >
      {number}
    </span>
  );
}

export function UpcomingMark({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      data-testid="book-upcoming-mark"
      className={`${inline ? 'shrink-0' : 'absolute'} inline-flex items-center gap-[5px] rounded-[5px] border-[1.5px] border-dashed border-[var(--book-pencil)] text-[var(--book-ink-3)]`}
      style={{
        ...(inline
          ? { marginTop: PAGE_CHROME.pencilMarkTop }
          : { right: PAGE_W - PAGE_CHROME.headerX - PAGE_HEADER_W.upcoming, top: PAGE_CHROME.headerY + PAGE_CHROME.pencilMarkTop }),
        padding: '5px 10px',
        fontFamily: 'var(--font-hand)',
        fontWeight: 700,
        fontSize: 14,
        transform: `rotate(${PAGE_CHROME.pencilMarkRotationDeg}deg)`,
      }}
    >
      <Clock aria-hidden="true" width={12} height={12} strokeWidth={1.6} />
      {t('book.page.upcoming')}
    </span>
  );
}

function DayHeader({
  page,
  trip,
  locale,
  upcoming,
}: {
  page: JournalPageDocV2;
  trip: JournalTripDto;
  locale: string;
  upcoming: boolean;
}) {
  const { t } = useTranslation();
  const day = findDay(trip, page.dayId, page.dayNumber);
  const number = day?.dayNumber ?? page.dayNumber ?? null;
  const dateLabel = formatPageDate(day?.date, locale, LONG_DAY_FORMAT);
  const title = day?.title.trim() ?? '';

  return (
    <div
      data-testid="book-page-header"
      className="absolute flex items-start gap-3"
      style={{
        left: PAGE_CHROME.headerX,
        top: PAGE_CHROME.headerY,
        width: upcoming ? PAGE_HEADER_W.upcoming : PAGE_HEADER_W.arrived,
        height: PAGE_CHROME.headerH,
      }}
    >
      <div data-testid="book-page-title-column" className="min-w-0 flex-1">
        {number !== null && number > 0 && (
          <span className="block font-numeric font-semibold text-[var(--book-green-ink)]" style={{ fontSize: 13, lineHeight: '14px', letterSpacing: '0.06em' }}>
            {t('book.page.day', { number })}
          </span>
        )}
        <h3
          data-testid="book-page-title"
          className="font-medium"
          style={{ fontSize: 31, lineHeight: '34px', letterSpacing: '-0.02em', ...ELLIPSIS }}
        >
          {title || dateLabel}
        </h3>
        {title && dateLabel && (
          <span className="block truncate italic text-[var(--book-ink-3)]" style={{ fontSize: 13.5, lineHeight: '16px', ...DESCENDER_ROOM }}>
            {dateLabel}
          </span>
        )}
      </div>
      {upcoming && <UpcomingMark inline />}
    </div>
  );
}

function OpenerHeader({ trip, locale }: { trip: JournalTripDto; locale: string }) {
  const slot = openerHeaderBox();
  const dates = formatVisitDateRange(trip.startDate, trip.endDate, locale);
  const countries = trip.countries
    .map((c) => getCountryName(c.code, locale))
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      data-testid="book-page-header"
      className="absolute overflow-hidden"
      style={{ left: `${slot.x}%`, top: `${slot.y}%`, width: `${slot.w}%`, height: `${slot.h}%` }}
    >
      <h2
        data-testid="book-opener-title"
        className="overflow-hidden font-medium [overflow-wrap:anywhere]"
        style={{
          fontSize: OPENER_TITLE.size,
          lineHeight: OPENER_TITLE.lineHeight,
          letterSpacing: '-0.025em',
          ...lineClamp(OPENER_TITLE.lines),
          ...DESCENDER_ROOM,
        }}
      >
        {trip.title}
      </h2>
      <div className="flex items-baseline gap-3" style={{ marginTop: OPENER_TITLE.datesGap }}>
        {dates && (
          <span
            className="block shrink-0 font-numeric font-medium text-[var(--book-ink-2)]"
            style={{ fontSize: OPENER_TITLE.datesSize, lineHeight: `${OPENER_TITLE.datesLine}px`, letterSpacing: '0.04em' }}
          >
            {dates}
          </span>
        )}
        <SharedWith trip={trip} />
      </div>
      {countries && (
        <span className="block truncate italic text-[var(--book-ink-3)]" style={{ fontSize: OPENER_TITLE.countriesSize, lineHeight: `${OPENER_TITLE.countriesLine}px`, ...DESCENDER_ROOM }}>
          {countries}
        </span>
      )}
    </div>
  );
}

export function PageHeader({
  page,
  trip,
  locale,
  upcoming,
}: {
  page: JournalPageDocV2 | null;
  trip: JournalTripDto;
  locale: string;
  upcoming: boolean;
}) {
  if (page?.kind === 'day') return <DayHeader page={page} trip={trip} locale={locale} upcoming={upcoming} />;
  if (page?.kind === 'opener') return <OpenerHeader trip={trip} locale={locale} />;
  return null;
}
