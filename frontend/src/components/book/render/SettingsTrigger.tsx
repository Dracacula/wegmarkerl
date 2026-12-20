import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, TOUCH_HIT } from '../config/shell';

/** The phone bar's settings button; the settings menu clones its props onto it. */
export const SettingsTrigger = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(function SettingsTrigger(props, ref) {
  const { t } = useTranslation();
  const label = t('app.settings');
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      data-testid="app-settings"
      aria-label={label}
      title={label}
      className={`${TOUCH_HIT} grid size-8 shrink-0 place-items-center rounded-full border-0 p-0 ${FOCUS}`}
      style={{ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: '0 0 0 1px var(--book-rule-strong)' }}
    >
      <Settings aria-hidden="true" width={18} height={18} />
    </button>
  );
});
