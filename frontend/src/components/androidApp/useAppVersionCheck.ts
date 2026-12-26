import { useEffect, useRef, useState } from 'react';
import { androidApp, useAppState, type UpdateStep } from '@/lib/androidApp';
import { FOUND_CLOSE_MS, type UpdateCheckState } from '@/components/layout/VersionCheckItem';
import { restoreUpdateBanner } from './updateDismissal';

function checkState(step: UpdateStep): UpdateCheckState {
  switch (step) {
    case 'none':
      return 'idle';
    case 'checking':
      return 'checking';
    case 'upToDate':
      return 'up-to-date';
    case 'checkFailed':
      return navigator.onLine ? 'unavailable' : 'offline';
    default:
      return 'update-found';
  }
}

/** The app also checks by itself. The result of such a check is only worth a line when there is an update. */
export function useAppVersionCheck(onUpdateFound: () => void) {
  const app = useAppState();
  const [asked, setAsked] = useState(false);
  const found = useRef(onUpdateFound);
  found.current = onUpdateFound;

  const result = checkState(app?.update.step ?? 'none');
  const state = asked || result === 'update-found' ? result : 'idle';
  const foundOnRequest = asked && result === 'update-found';

  useEffect(() => {
    if (!foundOnRequest) return;
    const timer = window.setTimeout(() => {
      setAsked(false);
      found.current();
    }, FOUND_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [foundOnRequest]);

  return {
    state,
    version: app?.appVersion,
    check: () => {
      setAsked(true);
      restoreUpdateBanner();
      return androidApp.checkUpdate();
    },
    reset: () => setAsked(false),
  };
}
