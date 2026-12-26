import { useTranslation } from 'react-i18next';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { Button, ProgressBar } from '@/components/ui';
import { CopyRows } from './CopyRows';
import type { CopyRow } from './copyRun';

export function CopyProgress({ rows, stopping, onStop }: { rows: CopyRow[]; stopping: boolean; onStop: () => void }) {
  const { t } = useTranslation();
  const total = rows.length;
  const done = rows.filter((row) => row.status !== 'waiting' && row.status !== 'copying').length;

  return (
    <>
      <PageHeading title={t('androidApp.copy.progressTitle')} />
      <p role="status" className="text-xs text-[var(--ink-muted)] tabular-nums mt-4 mb-1.5">
        {t('androidApp.copy.progress', { done: Math.min(done + 1, total), total })}
      </p>
      <ProgressBar value={done} max={total} label={t('androidApp.copy.progressTitle')} />
      <CopyRows rows={rows} />
      <Button variant="ghost" size="lg" className="w-full mt-3" loading={stopping} onClick={onStop}>
        {t('androidApp.copy.stop')}
      </Button>
    </>
  );
}
