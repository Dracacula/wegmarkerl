import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/app/AuthContext';
import { useToast } from '@/components/ui';
import { androidApp, refreshAppState, type PickedBackup } from '@/lib/androidApp';
import { readLastBackup, writeLastBackup } from './lastBackup';
import { useShowDeviceTrips } from './places';

export type BackupInfo = NonNullable<PickedBackup['info']>;

const PROBLEM_KEYS = {
  unreadable: 'androidApp.backup.notABackup',
  newer: 'androidApp.backup.newerVersion',
} as const;

export function useBackup() {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const { refresh } = useAuth();
  const showDeviceTrips = useShowDeviceTrips();
  const [lastBackup, setLastBackup] = useState(readLastBackup);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [confirm, setConfirm] = useState<BackupInfo | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const picking = useRef(false);

  const remember = (isoTime: string) => {
    writeLastBackup(isoTime);
    setLastBackup(isoTime);
  };

  const save = async () => {
    setSaving(true);
    setSaveFailed(false);
    const outcome = await androidApp.backUp().catch((error: unknown) => {
      console.error(error);
      return 'failed' as const;
    });
    setSaving(false);
    if (outcome === 'failed') setSaveFailed(true);
    if (outcome === 'saved') {
      remember(new Date().toISOString());
      pushToast({ title: t('androidApp.backup.saved') });
    }
  };

  const restore = async (info: BackupInfo) => {
    setRestoring(true);
    try {
      await androidApp.restore();
    } catch (error) {
      console.error(error);
      setRestoring(false);
      setConfirm(null);
      setRestoreError('androidApp.backup.restoreFailed');
      androidApp.discardBackup().catch(console.error);
      // The device's server has started again and only takes changes with its new token.
      await refresh();
      return;
    }
    remember(info.createdAt);
    pushToast({ title: t('androidApp.backup.restored', { count: info.trips }) });
    await refreshAppState().catch(console.error);
    await showDeviceTrips();
  };

  const choose = async () => {
    if (picking.current) return;
    picking.current = true;
    setRestoreError(null);
    try {
      const { info, problem } = await androidApp.pickBackup();
      // Trips may have been added since the app was last asked, and those must not be replaced without a question.
      const { phoneTrips } = await refreshAppState();
      if (problem) setRestoreError(PROBLEM_KEYS[problem]);
      else if (info && phoneTrips === 0) await restore(info);
      else if (info) setConfirm(info);
    } catch (error) {
      console.error(error);
      setRestoreError(PROBLEM_KEYS.unreadable);
    } finally {
      picking.current = false;
    }
  };

  const keep = () => {
    if (restoring) return;
    setConfirm(null);
    androidApp.discardBackup().catch(console.error);
  };

  return { lastBackup, saving, saveFailed, save, confirm, restoring, restoreError, choose, restore, keep };
}
