import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOptionalAuth } from '@/app/AuthContext';
import { api } from '@/lib/api';
import { keepsTripsOnPhone } from '@/lib/androidApp';
import { isPhoneOffline, usePhoneOffline } from '@/lib/connection';

/** Holds how many routes the last try was for, or {@link NOT_TRIED}. */
const ROUTES_WAIT_KEY = 'wegmarkerl.routesWait';
const NOT_TRIED = 'new';

/** Routes made without internet are straight-line estimates. They are calculated once the connection is back. */
export function RouteCatchUp() {
  const queryClient = useQueryClient();
  const offline = usePhoneOffline();
  const signedIn = Boolean(useOptionalAuth()?.user);

  useEffect(() => {
    if (!keepsTripsOnPhone()) return;
    if (offline) {
      localStorage.setItem(ROUTES_WAIT_KEY, NOT_TRIED);
      return;
    }
    // Signing in brings the token without which the server takes no changes.
    const lastTried = localStorage.getItem(ROUTES_WAIT_KEY);
    if (!signedIn || lastTried === null) return;

    api.admin
      .recalculateAllRoutes(true)
      .then(({ queuedCount, truncated }) => {
        if (!isPhoneOffline()) {
          // Asked for is not calculated: behind a hotel's sign-in page every route fails, and the server takes a limited
          // number at once. So the next start tries again, until none is left or only those no service can calculate.
          const done = !truncated && (queuedCount === 0 || String(queuedCount) === lastTried);
          if (done) localStorage.removeItem(ROUTES_WAIT_KEY);
          else localStorage.setItem(ROUTES_WAIT_KEY, String(queuedCount));
        }
        return queryClient.invalidateQueries({ queryKey: ['trip'] });
      })
      .catch((error: unknown) => console.warn('Waiting routes were not calculated', error));
  }, [offline, signedIn, queryClient]);

  return null;
}
