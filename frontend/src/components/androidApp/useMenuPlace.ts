import { useLocation } from 'react-router-dom';
import { isAndroidApp, isAppPage, keepsTripsOnPhone } from '@/lib/androidApp';

export type MenuPlace = 'browser' | 'device' | 'server' | 'appPage';

export function useMenuPlace(): MenuPlace {
  const { pathname } = useLocation();
  if (isAppPage(pathname)) return 'appPage';
  if (keepsTripsOnPhone()) return 'device';
  return isAndroidApp() ? 'server' : 'browser';
}
