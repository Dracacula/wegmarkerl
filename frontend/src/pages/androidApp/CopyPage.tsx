import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui';
import { androidApp, hostOf, useAppState, type AppState, type CopyTrip } from '@/lib/androidApp';
import { CopyProgress } from './CopyProgress';
import { CopyResult } from './CopyResult';
import { CopySelection } from './CopySelection';
import { PlaceView } from './PlaceView';
import { useReturnToPlace } from './places';
import { useCopyRun } from './useCopyRun';
import { useIgnoreBack } from './useIgnoreBack';

export function CopyPage() {
  const state = useAppState();
  return (
    <AuthLayout>
      {state && (state.mode === 'server' ? <Copy state={state} /> : <PlaceView state={state} />)}
    </AuthLayout>
  );
}

function Copy({ state }: { state: AppState }) {
  const { t } = useTranslation();
  const back = useReturnToPlace(state);
  const run = useCopyRun();
  const [trips, setTrips] = useState<CopyTrip[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const host = hostOf(state.serverOrigin);
  useIgnoreBack(run.running);

  useEffect(() => {
    androidApp.listTrips().then(setTrips, (error: unknown) => {
      console.error(error);
      setListFailed(true);
    });
  }, []);

  if (run.running) return <CopyProgress rows={run.rows} stopping={run.stopping} onStop={run.stop} />;
  if (run.end) {
    return (
      <CopyResult
        rows={run.rows}
        end={run.end}
        host={host}
        serverOrigin={state.serverOrigin}
        onContinue={run.continueRest}
        onBack={back}
      />
    );
  }
  if (trips) return <CopySelection trips={trips} host={host} onCopy={run.start} onBack={back} />;
  return (
    <>
      <PageHeading title={t('androidApp.copy.title')}>{t(listFailed ? 'app.loadFailed' : 'app.loading')}</PageHeading>
      <Button variant="ghost" size="lg" className="w-full mt-2" onClick={back}>
        {t('androidApp.back')}
      </Button>
    </>
  );
}
