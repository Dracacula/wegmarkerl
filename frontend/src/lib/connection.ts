import { useEffect, useState } from 'react';
import { keepsTripsOnPhone } from './androidApp';

function hasConnection(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}

/** Whether trips can be saved. Always, when they are kept on this phone. */
export function canReachTrips(): boolean {
  return keepsTripsOnPhone() || hasConnection();
}

/** For maps, search, routes and weather, which need the internet also when trips are kept on this phone. */
export function useInternetStatus(): boolean {
  const [online, setOnline] = useState<boolean>(hasConnection);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return online;
}

export function useCanReachTrips(): boolean {
  const online = useInternetStatus();
  return keepsTripsOnPhone() || online;
}

/** Trips can be edited, but maps, search, routes and weather have to wait. */
export function isPhoneOffline(): boolean {
  return keepsTripsOnPhone() && !hasConnection();
}

export function usePhoneOffline(): boolean {
  const online = useInternetStatus();
  return keepsTripsOnPhone() && !online;
}
