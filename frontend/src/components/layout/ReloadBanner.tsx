import { useTranslation } from 'react-i18next';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { applyPwaUpdate, dismissPwaUpdate } from '@/lib/pwaUpdate';
import { AppBanner } from './AppBanner';

export function ReloadBanner() {
  const { t } = useTranslation();
  return (
    <AppBanner
      icon={<RefreshCw className="h-4 w-4 text-[var(--route-ink)] shrink-0" aria-hidden="true" />}
      title={t('app.updateAvailable')}
      actions={
        <>
          <Button size="sm" variant="primary" className="shrink-0 coarse:h-11" onClick={() => void applyPwaUpdate()}>
            {t('app.reload')}
          </Button>
          <button
            type="button"
            onClick={dismissPwaUpdate}
            aria-label={t('app.close')}
            className="h-9 w-9 sm:h-8 sm:w-8 coarse:h-11 coarse:w-11 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] atlas-interactive cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      }
    >
      <div className="text-xs text-[var(--ink-muted)] mt-0.5">{t('app.updateDescription')}</div>
    </AppBanner>
  );
}
