import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/app/AuthContext';
import { useToast } from '@/components/ui';
import { APP_PAGES_PATH, androidApp, type AppState } from '@/lib/androidApp';
import { clearAllOfflineData } from '@/lib/offline';
import { queryClient } from '@/lib/queryClient';

/** Opens the device's trip list with nothing left over from before, signed in as the device's server says. */
export function useShowDeviceTrips() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  return useCallback(async () => {
    queryClient.clear();
    await clearAllOfflineData();
    await refresh();
    navigate('/', { replace: true });
  }, [refresh, navigate]);
}

export function useSwitchToDevice() {
  const showDeviceTrips = useShowDeviceTrips();
  const { pushToast } = useToast();
  const { t } = useTranslation();
  return useCallback(async () => {
    await androidApp.usePhone();
    pushToast({ title: t('androidApp.place.nowDevice') });
    await showDeviceTrips();
  }, [showDeviceTrips, pushToast, t]);
}

export function useReturnToPlace(state: AppState | null) {
  const navigate = useNavigate();
  return useCallback(() => {
    if (!state) return;
    if (state.mode === 'server' && state.serverOrigin) androidApp.openServer(state.serverOrigin).catch(console.error);
    else navigate(state.mode === 'new' ? `${APP_PAGES_PATH}/start` : '/', { replace: true });
  }, [state, navigate]);
}
