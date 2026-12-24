import { Suspense, lazy, useEffect } from 'react';
import { useBreakpoint } from '@/lib/useBreakpoint';
import type { TripMapProps } from './TripMap';

const loadTripMap = () => import('./TripMap');
const LoadedTripMap = lazy(() => loadTripMap().then((module) => ({ default: module.TripMap })));

/** Longest wait for a quiet moment. Browsers without idle callbacks (Safari) wait this long. */
const PRELOAD_WAIT_MS = 2000;

/** The trip map without its library (over 1 MB) in the way of the page it is on. */
export function TripMap(props: TripMapProps) {
  return (
    <Suspense fallback={<div className="w-full h-full bg-[var(--surface-inset)]" />}>
      <LoadedTripMap {...props} />
    </Suspense>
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
