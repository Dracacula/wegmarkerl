import { useTranslation } from 'react-i18next';
import { PAGE_CHROME } from '../config/pageChrome';
import { FULL_DATE_FORMAT, formatPageDate } from './pageDates';

/** A link opened before the trip starts shows the opener only; this pencil line says when the journal begins. */
export function BeginsOnNote({ date }: { date: string }) {
  const { t, i18n } = useTranslation();
  const label = formatPageDate(date, i18n.language, FULL_DATE_FORMAT);
  if (!label) return null;
  return (
    <p
      data-testid="book-begins-on"
      className="pointer-events-none absolute m-0 text-center text-[var(--book-ink-3)]"
      style={{
        left: PAGE_CHROME.headerX,
        right: PAGE_CHROME.headerX,
        bottom: PAGE_CHROME.beginsOnBottom,
        fontFamily: 'var(--font-hand)',
        fontSize: PAGE_CHROME.beginsOnSize,
      }}
    >
      {t('book.share.beginsOn', { date: label })}
    </p>
  );
}
