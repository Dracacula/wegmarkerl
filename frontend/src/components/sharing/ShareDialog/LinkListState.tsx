import React from 'react';
import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import { errorMessage } from '@/lib/formatters';
import { Alert, Button, Skeleton } from '@/components/ui';

export function LinkListState<T>({
  query,
  skeletonClass,
  emptyText,
  children,
}: {
  query: UseQueryResult<T[]>;
  skeletonClass: string;
  emptyText: string;
  children: (item: T) => React.ReactNode;
}) {
  const { t } = useTranslation();

  if (query.isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className={skeletonClass} />
        <Skeleton className={skeletonClass} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <Alert
        tone="danger"
        title={t('app.loadFailed')}
        description={errorMessage(query.error)}
        action={
          <Button size="sm" variant="secondary" onClick={() => query.refetch()}>
            {t('app.retry')}
          </Button>
        }
      />
    );
  }
  if (!query.data || query.data.length === 0) {
    return <p className="text-xs text-[var(--ink-muted)]">{emptyText}</p>;
  }
  return <div className="space-y-2.5">{query.data.map(children)}</div>;
}
