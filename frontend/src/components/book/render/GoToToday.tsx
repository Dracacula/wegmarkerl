import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS } from '../config/shell';

export function GoToToday({ onGo }: { onGo(): void }) {
  const { t } = useTranslation();
  return (
    <>
      <span aria-hidden="true" className="h-[18px] w-px bg-[var(--book-desk-line)]" />
      <button
        type="button"
        data-testid="go-to-today"
        onClick={onGo}
        className={`inline-flex items-center gap-1.5 border-0 bg-transparent p-0 text-sm font-semibold text-[var(--book-desk-ink)] ${FOCUS}`}
      >
        <Bookmark aria-hidden="true" width={15} height={15} />
        {t('book.nav.today')}
      </button>
    </>
  );
}
