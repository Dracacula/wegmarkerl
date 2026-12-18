const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** Formats a server date string (`yyyy-MM-dd`) without going through the browser's local time zone. */
export function formatPageDate(
  iso: string | null | undefined,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string {
  const match = iso ? ISO_DAY.exec(iso) : null;
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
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
