import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { FullPageState, Skeleton, buttonClass } from '@/components/ui';

export function SharedTripLoading() {
  return (
    <div className="h-[100dvh] flex flex-col bg-[var(--canvas)] overflow-hidden">
      <AppHeader
        leading={<BrandMark to="/" />}
        trailing={<SettingsMenu />}
      />
      <div className="flex-1 p-6 max-w-3xl w-full mx-auto space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}

export function SharedTripNotFound() {
  const { t } = useTranslation();
  return (
    <FullPageState
      header={
        <AppHeader
          leading={<BrandMark to="/" />}
          trailing={<SettingsMenu />}
        />
      }
      icon={
        <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
          <Compass className="h-6 w-6" />
        </div>
      }
      title={t('app.name')}
      description={t('sharing.shareNotFound')}
      action={
        <Link to="/" className={buttonClass('primary', 'md')}>
          {t('app.goToWegmarkerl')}
        </Link>
      }
    />
  );
}
