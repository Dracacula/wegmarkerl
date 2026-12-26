import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui';
import { formatLocalDate, getAppLocale } from '@/i18n';
import { APP_PAGES_PATH, androidApp, hostOf, useAppState, type AppState } from '@/lib/androidApp';
import { useSwitchToDevice } from './places';
import { checkServer } from './serverCheck';
import { useLatestRun } from './useLatestRun';

export function UnreachablePage() {
  const state = useAppState();
  return <AuthLayout>{state && <Unreachable state={state} />}</AuthLayout>;
}

function Unreachable({ state }: { state: AppState }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const switchToDevice = useSwitchToDevice();
  const run = useLatestRun();
  const [trying, setTrying] = useState(false);
  const [failedAt, setFailedAt] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const pending = useRef(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const { serverOrigin } = state;
  const host = hostOf(serverOrigin);

  const retry = useCallback(async () => {
    if (!serverOrigin || pending.current) return;
    pending.current = true;
    const isCurrent = run.start();
    setTrying(true);
    const result = await checkServer(serverOrigin);
    pending.current = false;
    if (!isCurrent()) return;
    if (result.outcome === 'found') {
      androidApp.openServer(result.origin).catch(console.error);
      return;
    }
    setTrying(false);
    setFailedAt(new Date().toISOString());
  }, [serverOrigin, run]);

  useEffect(() => {
    retryButton.current?.focus();
  }, []);

  useEffect(() => {
    const online = () => void retry();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [retry]);

  const useDevice = async () => {
    run.cancel();
    pending.current = false;
    setTrying(false);
    setSwitching(true);
    try {
      await switchToDevice();
    } catch (error) {
      console.error(error);
      setSwitching(false);
    }
  };

  return (
    <>
      <PageHeading title={t('androidApp.unreachable.title')}>{t('androidApp.unreachable.text', { host })}</PageHeading>
      <Button
        ref={retryButton}
        variant="primary"
        size="lg"
        className="w-full mt-5"
        loading={trying}
        disabled={switching}
        onClick={retry}
      >
        {t('androidApp.unreachable.retry')}
      </Button>
      <p
        role="status"
        className={`text-xs mt-1 ${trying ? 'atlas-text-shimmer font-medium text-[var(--ink-secondary)]' : 'text-[var(--ink-muted)]'}`}
      >
        {trying
          ? t('androidApp.unreachable.retrying', { host })
          : failedAt &&
            t('androidApp.unreachable.stillFailed', {
              time: formatLocalDate(failedAt, getAppLocale(), { timeStyle: 'short' }),
            })}
      </p>
      <Button variant="secondary" size="lg" className="w-full mt-3" loading={switching} onClick={useDevice}>
        {t('androidApp.place.switchToDevice')}
      </Button>
      <p className="text-xs text-[var(--ink-muted)] mt-1.5">{t('androidApp.unreachable.useDeviceHint')}</p>
      <Button
        variant="ghost"
        size="lg"
        className="w-full mt-3"
        disabled={switching}
        onClick={() => navigate(`${APP_PAGES_PATH}/connect?view=address&from=unreachable`)}
      >
        {t('androidApp.unreachable.changeServer')}
      </Button>
    </>
  );
}
