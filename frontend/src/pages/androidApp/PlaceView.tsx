import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { PlaceChip } from '@/components/androidApp/PlaceChip';
import { Badge, Button } from '@/components/ui';
import { androidApp, hostOf, type AppState } from '@/lib/androidApp';
import { useReturnToPlace, useSwitchToDevice } from './places';
import { CHECK_ERROR_KEYS, checkServer } from './serverCheck';
import { useLatestRun } from './useLatestRun';

function PlaceOption({
  place,
  inUse,
  title,
  text,
  children,
}: {
  place: 'device' | 'server';
  inUse: boolean;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={`grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 py-3.5 ${inUse ? '' : 'border-t border-[var(--border-subtle)]'}`}
    >
      <PlaceChip place={place} active={inUse} />
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 min-h-8">
          <h2 className="text-sm font-semibold truncate">{title}</h2>
          {inUse && <Badge tone="primary">{t('androidApp.place.inUse')}</Badge>}
        </div>
        <p className="text-xs text-[var(--ink-muted)]">{text}</p>
        {children}
      </div>
    </div>
  );
}

export function PlaceView({ state }: { state: AppState }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const returnToPlace = useReturnToPlace(state);
  const switchToDevice = useSwitchToDevice();
  const run = useLatestRun();
  const [switching, setSwitching] = useState<'device' | 'server' | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const { mode, serverOrigin, phoneTrips } = state;
  const host = hostOf(serverOrigin);
  const busy = switching !== null;

  const toDevice = async () => {
    setSwitching('device');
    try {
      await switchToDevice();
    } catch (error) {
      console.error(error);
      setSwitching(null);
    }
  };

  const toServer = async () => {
    if (!serverOrigin) return;
    const isCurrent = run.start();
    setSwitching('server');
    setServerError(null);
    const result = await checkServer(serverOrigin);
    if (!isCurrent()) return;
    if (result.outcome === 'found' && result.origin) {
      androidApp.openServer(result.origin).catch(console.error);
      return;
    }
    setServerError(CHECK_ERROR_KEYS[result.outcome === 'found' ? 'notWegmarkerl' : result.outcome]);
    setSwitching(null);
  };

  const openAddress = () => navigate('/app/connect?view=address');

  const device = (
    <PlaceOption
      key="device"
      place="device"
      inUse={mode === 'phone'}
      title={t('androidApp.place.device')}
      text={
        phoneTrips === 0
          ? t('androidApp.place.deviceTextEmpty')
          : t('androidApp.place.deviceText', { count: phoneTrips })
      }
    >
      {mode === 'server' && (
        <>
          <Button
            variant="secondary"
            size="lg"
            className="w-full mt-3"
            loading={switching === 'device'}
            disabled={busy}
            onClick={toDevice}
          >
            {t('androidApp.place.switchToDevice')}
          </Button>
          {phoneTrips >= 1 && (
            <Button variant="ghost" size="lg" className="w-full mt-2" disabled={busy} onClick={() => navigate('/app/copy')}>
              {t('androidApp.menu.copyTrips')}
            </Button>
          )}
        </>
      )}
    </PlaceOption>
  );

  const server = (
    <PlaceOption
      key="server"
      place="server"
      inUse={mode === 'server'}
      title={serverOrigin ? host : t('androidApp.place.serverTitle')}
      text={t(serverOrigin ? 'androidApp.place.serverSavedText' : 'androidApp.place.serverText')}
    >
      {!serverOrigin && (
        <Button variant="secondary" size="lg" className="w-full mt-3" disabled={busy} onClick={openAddress}>
          {t('androidApp.start.connect')}
        </Button>
      )}
      {serverOrigin && mode === 'phone' && (
        <>
          <Button
            variant="secondary"
            size="lg"
            className="w-full mt-3"
            loading={switching === 'server'}
            disabled={busy}
            onClick={toServer}
          >
            {t('androidApp.place.switchToServer')}
          </Button>
          {serverError && (
            <p role="alert" className="text-xs text-[var(--danger-ink)] mt-2">
              {t(serverError, { host })}
            </p>
          )}
        </>
      )}
      {serverOrigin && (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full ${mode === 'server' ? 'mt-3' : 'mt-2'}`}
          disabled={busy}
          onClick={openAddress}
        >
          {t('androidApp.place.changeServer')}
        </Button>
      )}
    </PlaceOption>
  );

  return (
    <>
      <PageHeading title={t('androidApp.place.title')}>{t('androidApp.place.description')}</PageHeading>
      <div className="mt-2.5">{mode === 'server' ? [server, device] : [device, server]}</div>
      <Button variant="ghost" size="lg" className="w-full mt-2" disabled={busy} onClick={returnToPlace}>
        {t('androidApp.back')}
      </Button>
    </>
  );
}
