import { Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESK_BUTTON, FOCUS } from '../config/shell';
import { chromeButtonStyle } from './chromeButtonStyle';

export function ShareNeedsServerButton({ iconOnly, open, onOpen }: { iconOnly: boolean; open: boolean; onOpen(): void }) {
  const { t } = useTranslation();
  const label = t('book.share.button');
  return (
    <button
      type="button"
      data-testid="share-open"
      aria-label={label}
      title={label}
      onClick={onOpen}
      className={`${DESK_BUTTON} ${iconOnly ? 'w-8 p-0' : 'px-3.5'} ${FOCUS}`}
      style={chromeButtonStyle({ open })}
    >
      <Share2 aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
      {!iconOnly && <span className="min-w-0 truncate whitespace-nowrap">{label}</span>}
    </button>
  );
}
