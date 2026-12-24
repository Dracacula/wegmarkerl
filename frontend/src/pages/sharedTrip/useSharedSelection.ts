import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SharedTripDto } from '@/lib/types';
import type { MapFocusTarget } from '@/components/map/TripMap';
import { findStop } from './sharedViewRules';

export function useSharedSelection(trip: SharedTripDto | undefined) {
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [highlightedLegId, setHighlightedLegId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const mapFocusNonceRef = useRef(0);
  const focusStopOnMap = useCallback((stopId: string) => {
    setMapFocusTarget({ kind: 'stop', stopId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const focusLegOnMap = useCallback((legId: string) => {
    setMapFocusTarget({ kind: 'leg', legId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const pendingCarryOverFocusStopIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!trip || trip.days.length === 0) return;
    if (!activeDayId || !trip.days.some((d) => d.id === activeDayId)) {
      setActiveDayId(trip.days[0].id);
    }
  }, [trip, activeDayId]);

  // A carry-over jump changes the day, which clears the map focus: the stop is focused afterwards.
  useEffect(() => {
    setWeatherExpanded(false);
    if (pendingCarryOverFocusStopIdRef.current) {
      const targetStopId = pendingCarryOverFocusStopIdRef.current;
      pendingCarryOverFocusStopIdRef.current = null;
      focusStopOnMap(targetStopId);
    } else {
      setMapFocusTarget(null);
    }
  }, [activeDayId, focusStopOnMap]);

  const selectedStop = useMemo(
    () => (selectedStopId && trip ? findStop(trip.days, selectedStopId) : null),
    [selectedStopId, trip]
  );

  const jumpToCarryOverSource = (dayId: string, stopId: string) => {
    pendingCarryOverFocusStopIdRef.current = stopId;
    setActiveDayId(dayId);
    setSelectedStopId(stopId);
  };

  const selectStop = useCallback(
    (stopId: string) => {
      setSelectedStopId(stopId);
      focusStopOnMap(stopId);
    },
    [focusStopOnMap]
  );

  const selectLeg = useCallback(
    (legId: string) => {
      setHighlightedLegId(legId);
      focusLegOnMap(legId);
    },
    [focusLegOnMap]
  );

  return {
    activeDayId,
    setActiveDayId,
    weatherExpanded,
    setWeatherExpanded,
    selectedStopId,
    selectedStop,
    setSelectedStopId,
    highlightedLegId,
    setHighlightedLegId,
    mapFocusTarget,
    focusLegOnMap,
    jumpToCarryOverSource,
    selectStop,
    selectLeg,
  };
}
