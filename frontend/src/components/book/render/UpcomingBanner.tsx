import { Clock, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const PILL = 'inline-flex items-center gap-[9px] rounded-full px-[15px] py-[9px] text-[13px] font-medium leading-tight text-[var(--book-ink)]';
const PILL_STYLE = { background: 'var(--book-pop)', boxShadow: '0 0 0 1px var(--book-desk-line), 0 2px 6px -2px rgb(40 30 10/.2)' } as const;

export function UpcomingBanner({ title, days }: { title: string; days: number }) {
  const { t } = useTranslation();
  return (
    <>
      <span data-testid="upcoming-starts" className={PILL} style={PILL_STYLE}>
        <Clock aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
        <span>
          <b className="font-semibold">{t('book.upcoming.starts', { title, count: days })}</b> {t('book.upcoming.drafts')}
        </span>
      </span>
      <span data-testid="upcoming-share" className={PILL} style={PILL_STYLE}>
        <EyeOff aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
        {t('book.upcoming.share')}
      </span>
    </>
  );
}
