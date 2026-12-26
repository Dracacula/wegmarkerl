import { useTranslation } from 'react-i18next';
import { AlertCircle, Download, Loader2 } from 'lucide-react';
import { Button, ProgressBar } from '@/components/ui';
import { AppBanner } from '@/components/layout/AppBanner';
import { androidApp, type AppUpdateState } from '@/lib/androidApp';
import { BannerDismiss } from './BannerDismiss';
import { dismissUpdateBanner } from './updateDismissal';
import { updateViewFor } from './updateViews';

const ICONS = {
  download: <Download className="h-4 w-4 shrink-0 text-[var(--route-ink)]" aria-hidden="true" />,
  busy: <Loader2 className="h-4 w-4 shrink-0 text-[var(--route-ink)] animate-spin" aria-hidden="true" />,
  failed: <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger-ink)]" aria-hidden="true" />,
};

export function UpdateBanner({ update }: { update: AppUpdateState }) {
  const { t, i18n } = useTranslation();
  const view = updateViewFor(update.step);
  if (!view) return null;

  const megabytes = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const values = {
    version: update.version ?? '',
    size: megabytes.format(update.total / 1048576),
    loaded: megabytes.format(update.received / 1048576),
    total: megabytes.format(update.total / 1048576),
  };
  const textKey = update.step === 'available' && update.total === 0 ? 'androidApp.update.availableTextNoSize' : view.text;
  const downloading = update.step === 'downloading';
  const { action } = view;

  return (
    <AppBanner
      icon={ICONS[view.icon]}
      title={t(view.title)}
      actions={
        <>
          {action && (
            <Button
              size="sm"
              variant={action.variant}
              className="shrink-0 coarse:h-11"
              onClick={() => void androidApp[action.call]()}
            >
              {t(action.label)}
            </Button>
          )}
          {view.dismissible && <BannerDismiss label={t('androidApp.update.later')} onDismiss={dismissUpdateBanner} />}
        </>
      }
    >
      {/* Off while downloading, or the live region would read every progress step aloud. */}
      <div
        aria-live={downloading ? 'off' : undefined}
        className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums"
      >
        {t(textKey, values)}
      </div>
      {downloading && <ProgressBar className="mt-1.5" value={update.received} max={update.total} />}
    </AppBanner>
  );
}
