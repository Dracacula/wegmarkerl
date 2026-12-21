import { Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESK_BUTTON } from '../config/shell';

/** Share's place in the header on a page with nothing to share: quiet, and it says why. */
export function ShareUnavailable({ iconOnly }: { iconOnly: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid="share-open"
      disabled
      aria-label={t('book.share.button')}
      title={t('book.share.unavailable')}
      className={`${DESK_BUTTON} cursor-default ${iconOnly ? 'w-8 p-0' : 'px-3.5'}`}
      style={{ color: 'var(--book-pencil)', boxShadow: '0 0 0 1px var(--book-rule)' }}
    >
      <Share2 aria-hidden="true" width={16} height={16} className="shrink-0" />
      {!iconOnly && <span className="min-w-0 truncate whitespace-nowrap">{t('book.share.button')}</span>}
    </button>
  );
}
