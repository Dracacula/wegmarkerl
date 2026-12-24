import { dateFormatter } from '@/lib/dateFormat';
import { parseIsoDay } from '../domain/isoDay';

/** Formats a server date string (`yyyy-MM-dd`) without going through the browser's local time zone. */
export function formatPageDate(
  iso: string | null | undefined,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  const parts = parseIsoDay(iso);
  if (!parts) return '';
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  try {
    return dateFormatter(locale, { ...options, timeZone: 'UTC' }).format(date);
  } catch {
    return '';
  }
}

export const LONG_DAY_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
};
export const SHORT_DAY_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
export const FULL_DATE_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
