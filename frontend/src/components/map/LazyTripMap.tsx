import { Suspense, lazy, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { Alert, Button } from '@/components/ui';
import { useBreakpoint } from '@/lib/useBreakpoint';
import type { TripMapProps } from './TripMap';

const loadTripMap = () => import('./TripMap');
const lazyTripMap = () => lazy(() => loadTripMap().then((module) => ({ default: module.TripMap })));
// `lazy` keeps a failed attempt for good, so another one needs a new component.
let LoadedTripMap = lazyTripMap();

/** Reads the newest attempt itself: after a retry the error boundary draws the same children again. */
function NewestTripMap(props: TripMapProps) {
  return <LoadedTripMap {...props} />;
}

/** Longest wait for a quiet moment. Browsers without idle callbacks (Safari) wait this long. */
const PRELOAD_WAIT_MS = 2000;

function MapNotLoaded({ onRetry }: { onRetry(): void }) {
  const { t } = useTranslation();
  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--surface-inset)] p-4">
      <Alert
        tone="danger"
        title={t('app.loadFailed')}
        action={
          <Button size="sm" variant="secondary" onClick={onRetry}>
            {t('app.retry')}
          </Button>
        }
      />
    </div>
  );
}

/** The trip map without its library (over 1 MB) in the way of the page it is on, also when it cannot be loaded. */
export function TripMap(props: TripMapProps) {
  return (
    <ErrorBoundary
      fallback={(retry) => (
        <MapNotLoaded
          onRetry={() => {
            LoadedTripMap = lazyTripMap();
            retry();
          }}
        />
      )}
    >
      <Suspense fallback={<div className="w-full h-full bg-[var(--surface-inset)]" />}>
        <NewestTripMap {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

/**
 * Loads the map while the trip is still on its way. On a phone the map has its own tab: there it waits for a
 * quiet moment, but does not wait for the tab, because by then the connection may be gone.
 */
export function useTripMapPreload() {
  const isPhone = useBreakpoint() === 'phone';
  useEffect(() => {
    // A failed attempt is not an error yet: the map tries again when it is shown.
    const preload = () => void loadTripMap().catch(() => undefined);
    if (!isPhone) {
      preload();
      return;
    }
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = window.setTimeout(preload, PRELOAD_WAIT_MS);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(preload, { timeout: PRELOAD_WAIT_MS });
    return () => window.cancelIdleCallback(idle);
  }, [isPhone]);
}
