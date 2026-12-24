import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOptionalAuth } from '@/app/AuthContext';
import { api } from '@/lib/api';
import { keepsTripsOnPhone } from '@/lib/androidApp';
import { usePhoneOffline } from '@/lib/connection';

const ROUTES_WAIT_KEY = 'wegmarkerl.routesWait';

/** Routes made without internet are straight-line estimates. They are calculated once the connection is back. */
export function RouteCatchUp() {
  const queryClient = useQueryClient();
  const offline = usePhoneOffline();
  const signedIn = Boolean(useOptionalAuth()?.user);

  useEffect(() => {
    if (!keepsTripsOnPhone()) return;
    if (offline) {
      localStorage.setItem(ROUTES_WAIT_KEY, '1');
      return;
    }
    // Signing in brings the token without which the server takes no changes.
    if (!signedIn || localStorage.getItem(ROUTES_WAIT_KEY) === null) return;

    api.admin
      .recalculateAllRoutes(true)
      .then(({ truncated }) => {
        // The server asks public route services for a limited number at once; the rest follows at the next start.
        if (!truncated) localStorage.removeItem(ROUTES_WAIT_KEY);
        return queryClient.invalidateQueries({ queryKey: ['trip'] });
      })
      .catch((error: unknown) => console.warn('Waiting routes were not calculated', error));
  }, [offline, signedIn, queryClient]);

  return null;
}
