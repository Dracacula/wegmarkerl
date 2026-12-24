import { useTranslation } from 'react-i18next';
import { CopyPlus } from 'lucide-react';
import { Button } from '@/components/ui';
import { AppBanner } from '@/components/layout/AppBanner';
import { androidApp } from '@/lib/androidApp';
import { BannerDismiss } from './BannerDismiss';

export function CopyOfferBanner({ trips }: { trips: number }) {
  const { t } = useTranslation();
  return (
    <AppBanner
      icon={<CopyPlus className="h-4 w-4 shrink-0 text-[var(--route-ink)]" aria-hidden="true" />}
      title={t('androidApp.copy.offerTitle')}
      actions={
        <>
          <Button
            size="sm"
            variant="primary"
            className="shrink-0 coarse:h-11"
            onClick={() => void androidApp.declineCopy().then(() => androidApp.openPage('copy'))}
          >
            {t('androidApp.copy.offerAction')}
          </Button>
          <BannerDismiss label={t('androidApp.copy.notNow')} onDismiss={() => void androidApp.declineCopy()} />
        </>
      }
    >
      <div className="text-xs text-[var(--ink-muted)] mt-0.5">{t('androidApp.copy.offerBannerText', { count: trips })}</div>
    </AppBanner>
  );
}
