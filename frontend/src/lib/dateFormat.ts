const formatters = new Map<string, Intl.DateTimeFormat>();

/** Making a formatter costs far more than using it, and lists show the same kind of date many times. */
export function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // A formatter keeps the time zone it was made in, and people travel with the app open.
  const key = `${locale}|${new Date().getTimezoneOffset()}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}
