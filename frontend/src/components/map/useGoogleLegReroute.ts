import { useEffect, useRef } from 'react';
import type { TravelLegDto } from '@/lib/types';
import { shouldRerouteGoogleLegs } from './routeGeometry';

interface Options {
  day: { id: string; legs: TravelLegDto[] } | undefined;
  /** Before the config loads every map looks non-Google, so nothing happens until then. */
  configLoaded: boolean;
  isGoogleMap: boolean;
  readOnly: boolean;
  reroute: (dayId: string) => void;
}

/**
 * Google routes may not be shown on a non-Google map: when an editor opens a day, its Google
 * legs are re-routed with the current router. Each day is tried once per visit, whether the
 * attempt succeeds or fails, so refetches never repeat it.
 */
export function useGoogleLegReroute({ day, configLoaded, isGoogleMap, readOnly, reroute }: Options): void {
  const attempted = useRef(new Set<string>());
  const rerouteRef = useRef(reroute);
  rerouteRef.current = reroute;

  useEffect(() => {
    if (!configLoaded || !day || attempted.current.has(day.id)) return;
    if (!shouldRerouteGoogleLegs(day, isGoogleMap, readOnly)) return;
    attempted.current.add(day.id);
    rerouteRef.current(day.id);
  }, [configLoaded, isGoogleMap, readOnly, day]);
}
