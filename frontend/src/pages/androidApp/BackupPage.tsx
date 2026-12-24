import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Alert, Button, ConfirmDialog } from '@/components/ui';
import { formatLocalDate, getAppLocale } from '@/i18n';
import { useAppState, type AppState } from '@/lib/androidApp';
import { useReturnToPlace } from './places';
import { useBackup } from './useBackup';
import { useIgnoreBack } from './useIgnoreBack';

const mediumDate = (isoTime: string) => formatLocalDate(isoTime, getAppLocale(), { dateStyle: 'medium' });

export function BackupPage() {
  const state = useAppState();
  return <AuthLayout>{state && <Backup state={state} />}</AuthLayout>;
}

function Backup({ state }: { state: AppState }) {
  const { t } = useTranslation();
  const returnToPlace = useReturnToPlace(state);
  const backup = useBackup();
  const { confirm, restoring, saving } = backup;
  useIgnoreBack(restoring, !confirm);
  const busy = saving || restoring;

  return (
    <>
      <PageHeading title={t('androidApp.backup.title')}>{t('androidApp.backup.intro')}</PageHeading>
      <div className="h-px bg-[var(--border-subtle)] mt-5 mb-4" />
      <h2 className="text-xs font-semibold text-[var(--ink-secondary)]">{t('androidApp.backup.saveTitle')}</h2>
      <p className="text-xs text-[var(--ink-muted)]">{t('androidApp.backup.saveText')}</p>
      <p className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
        {backup.lastBackup
          ? t('androidApp.backup.last', { date: mediumDate(backup.lastBackup) })
          : t('androidApp.backup.never')}
      </p>
      <Button variant="primary" size="lg" className="w-full mt-3" loading={saving} disabled={restoring} onClick={backup.save}>
        <Download className="h-4 w-4" aria-hidden="true" />
        {t('androidApp.backup.save')}
      </Button>
      <p role="status" className="text-xs font-medium atlas-text-shimmer mt-1">
        {saving && t('androidApp.backup.preparing')}
      </p>
      {backup.saveFailed && <Alert tone="danger" className="mt-3" title={t('androidApp.backup.saveFailed')} />}
      <div className="h-px bg-[var(--border-subtle)] my-4" />
      <h2 className="text-xs font-semibold text-[var(--ink-secondary)]">{t('androidApp.backup.restoreTitle')}</h2>
      <p className="text-xs text-[var(--ink-muted)]">{t('androidApp.backup.restoreText')}</p>
      {backup.restoreError && <Alert tone="danger" className="mt-3" title={t(backup.restoreError)} />}
      <Button
        variant="secondary"
        size="lg"
        className="w-full mt-3"
        loading={restoring && !confirm}
        disabled={busy}
        onClick={backup.choose}
      >
        {t('androidApp.backup.chooseFile')}
      </Button>
      <p role="status" className="text-xs font-medium atlas-text-shimmer mt-1">
        {restoring && !confirm && t('androidApp.backup.restoring')}
      </p>
      <Button variant="ghost" size="lg" className="w-full mt-3" disabled={busy} onClick={returnToPlace}>
        {t('androidApp.back')}
      </Button>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && backup.keep()}
        tone="danger"
        loading={restoring}
        title={t('androidApp.backup.confirmTitle')}
        description={
          confirm && (
            <>
              {t('androidApp.backup.confirmBackupLine', { count: confirm.trips, date: mediumDate(confirm.createdAt) })}{' '}
              {t('androidApp.backup.confirmLossLine', { count: state.phoneTrips })}
              <span role="status" className="block text-xs font-medium atlas-text-shimmer mt-2 empty:mt-0">
                {restoring && t('androidApp.backup.restoring')}
              </span>
            </>
          )
        }
        cancelLabel={t('androidApp.backup.keep')}
        confirmLabel={t('androidApp.backup.replace')}
        onConfirm={() => (confirm ? backup.restore(confirm) : undefined)}
      />
    </>
  );
}
