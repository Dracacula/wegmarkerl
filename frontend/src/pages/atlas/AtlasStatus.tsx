import { useTranslation } from 'react-i18next';
import { AlertCircle, Globe2 } from 'lucide-react';
import { Button, Skeleton } from '@/components/ui';

export function AtlasLoading() {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6">
      <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
        <Globe2 className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-[var(--ink-secondary)]">
        {t('atlas.loading')}
      </p>
      <Skeleton className="h-2.5 w-44 rounded-full" />
    </div>
  );
}

export function AtlasLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex items-center justify-center p-6">
      <div className="max-w-sm w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--elevation-card)] p-6 text-center space-y-3">
        <div className="mx-auto h-11 w-11 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] inline-flex items-center justify-center">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-[var(--ink-primary)]">
          {t('atlas.loadError')}
        </p>
        <Button variant="primary" size="sm" onClick={onRetry}>
          {t('atlas.retry')}
        </Button>
      </div>
    </div>
  );
}
