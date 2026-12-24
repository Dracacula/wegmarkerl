import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import de from './de.json';
import { dateFormatter } from '@/lib/dateFormat';
import type { Locale } from '@/lib/types';

const STORAGE_KEY = 'wegmarkerl.locale';

function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'de' || saved === 'en') return saved;
  const nav = navigator.language?.toLowerCase() ?? '';
  if (nav.startsWith('de')) return 'de';
  return 'en';
}

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    de: { translation: de },
  },
  lng: detectInitialLocale(),
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function setAppLocale(locale: Locale) {
  i18n.changeLanguage(locale);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }
}

export function getAppLocale(): Locale {
  return i18n.language?.startsWith('de') ? 'de' : 'en';
}

export function formatLocalDate(
  isoDate: string | null | undefined,
  locale: Locale = getAppLocale(),
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }
): string {
  if (!isoDate) return '';
  const date = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00` : isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return dateFormatter(locale === 'de' ? 'de-DE' : 'en-GB', options).format(date);
}

export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  locale: Locale = getAppLocale()
): string {
  if (!start && !end) return '';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
  if (start && end) {
    return `${formatLocalDate(start, locale, { day: 'numeric', month: 'short' })} – ${formatLocalDate(end, locale, opts)}`;
  }
  return formatLocalDate(start ?? end, locale, opts);
}

export default i18n;
