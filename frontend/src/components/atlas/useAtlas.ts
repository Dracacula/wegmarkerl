import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import { useToast } from '@/components/ui';
import type {
  AtlasCountryDto,
  AtlasResponseDto,
  AtlasTripRouteDto,
  JournalResponseDto,
  PublicConfigDto,
} from '@/lib/types';
import { loadCountriesData, type CountriesDataset } from './countriesData';
import {
  applySegmentToMaskTracker,
  applyStrokesToMaskTracker,
  buildMainlandMask,
  createMaskProgressTracker,
  decodeStrokes,
  encodeStrokesWithinCap,
  REVEAL_PROGRESS_THRESHOLD,
  type AtlasStroke,
  type MainlandMask,
  type MaskProgressTracker,
} from './atlasStrokes';

const SCRATCH_SAVE_THROTTLE_MS = 2500;
const REVEAL_FADE_MS = 380;
const JUST_REVEALED_MS = 2500;

export interface UseAtlasOptions {
  reducedMotion: boolean;
}

export interface UseAtlasResult {
  atlas: AtlasResponseDto | undefined;
  dataset: CountriesDataset | undefined;
  config: PublicConfigDto | undefined;
  countries: readonly AtlasCountryDto[];
  countriesByCode: ReadonlyMap<string, AtlasCountryDto>;
  underFoilCodes: readonly string[];
  routes: readonly AtlasTripRouteDto[];
  scratchedCount: number;
  underFoilCount: number;
  plannedCount: number;
  strokesByCode: ReadonlyMap<string, readonly AtlasStroke[]>;
  progressByCode: ReadonlyMap<string, number>;
  revealingAlphaByCode: ReadonlyMap<string, number>;
  justRevealedCode: string | null;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  addScratchPoint: (
    code: string,
    lng: number,
    lat: number,
    radiusDeg: number,
    isStart: boolean
  ) => void;
  flushScratch: (code: string) => void;
  revealCountry: (code: string) => void;
}

const EMPTY_COUNTRIES: readonly AtlasCountryDto[] = [];
const EMPTY_ROUTES: readonly AtlasTripRouteDto[] = [];

export function useAtlas({ reducedMotion }: UseAtlasOptions): UseAtlasResult {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const { pushToast } = useToast();

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const setAtlasWaitingRef = useRef(auth?.setAtlasWaiting);
  setAtlasWaitingRef.current = auth?.setAtlasWaiting;

  const atlasQuery = useQuery<AtlasResponseDto>({
    queryKey: ['atlas'],
    queryFn: () => api.atlas.get(),
    staleTime: 0,
  });

  const countriesQuery = useQuery<CountriesDataset>({
    queryKey: ['atlas', 'countries'],
    queryFn: () => loadCountriesData(),
    staleTime: Infinity,
  });

  const configQuery = useQuery<PublicConfigDto>({
    queryKey: ['public-config'],
    queryFn: () => api.config.get(),
    staleTime: 5 * 60_000,
  });

  const datasetRef = useRef<CountriesDataset | undefined>(countriesQuery.data);
  datasetRef.current = countriesQuery.data;

  const maskCacheRef = useRef<Map<string, MainlandMask>>(new Map());
  const progressTrackersRef = useRef<Map<string, MaskProgressTracker>>(new Map());
  const strokesRef = useRef<Map<string, AtlasStroke[]>>(new Map());
  const progressRef = useRef<Map<string, number>>(new Map());
  const dirtyCodesRef = useRef<Set<string>>(new Set());
  const revisionRef = useRef<Map<string, number>>(new Map());
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const revealingCodesRef = useRef<Set<string>>(new Set());
  const revealRafsRef = useRef<Map<string, number>>(new Map());
  const justRevealedTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const [strokesByCode, setStrokesByCode] = useState<Map<string, AtlasStroke[]>>(
    () => new Map()
  );
  const [progressByCode, setProgressByCode] = useState<Map<string, number>>(
    () => new Map()
  );
  const [revealingAlphaByCode, setRevealingAlphaByCode] = useState<Map<string, number>>(
    () => new Map()
  );
  const [justRevealedCode, setJustRevealedCode] = useState<string | null>(null);

  // Sync waiting badge count into AuthContext whenever atlas data updates.
  const underFoilCountFromServer = atlasQuery.data?.underFoilCount;
  useEffect(() => {
    if (typeof underFoilCountFromServer === 'number') {
      setAtlasWaitingRef.current?.(underFoilCountFromServer);
    }
  }, [underFoilCountFromServer]);

  const getMask = useCallback((code: string): MainlandMask | null => {
    const cached = maskCacheRef.current.get(code);
    if (cached) return cached;

    const geom = datasetRef.current?.byCode.get(code);
    if (!geom) return null;

    const built = buildMainlandMask(geom);
    maskCacheRef.current.set(code, built);
    return built;
  }, []);

  // Hydrate local strokes and mainland progress from server data without clobbering dirty edits.
  useEffect(() => {
    const atlas = atlasQuery.data;
    if (!atlas) return;

    const nextStrokes = new Map<string, AtlasStroke[]>();
    const nextProgress = new Map<string, number>();
    const nextTrackers = new Map<string, MaskProgressTracker>();

    for (const country of atlas.countries) {
      const code = country.code;

      if (revealRafsRef.current.has(code)) {
        const fadingStrokes = strokesRef.current.get(code);
        if (fadingStrokes && fadingStrokes.length > 0) {
          nextStrokes.set(code, fadingStrokes);
        }
        continue;
      }

      if (country.state !== 'UnderFoil' || revealingCodesRef.current.has(code)) {
        continue;
      }

      const strokes = dirtyCodesRef.current.has(code)
        ? (strokesRef.current.get(code) ?? [])
        : decodeStrokes(country.strokes);

      if (strokes.length > 0) {
        nextStrokes.set(code, strokes);
        const mask = getMask(code);
        if (mask) {
          const tracker = createMaskProgressTracker(mask);
          nextProgress.set(code, applyStrokesToMaskTracker(tracker, strokes));
          nextTrackers.set(code, tracker);
        }
      }
    }

    progressTrackersRef.current = nextTrackers;
    strokesRef.current = nextStrokes;
    progressRef.current = nextProgress;
    setStrokesByCode(nextStrokes);
    setProgressByCode(nextProgress);
  }, [atlasQuery.data, countriesQuery.data, getMask]);

  const clearSaveTimer = useCallback((code: string) => {
    const timer = saveTimersRef.current.get(code);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      saveTimersRef.current.delete(code);
    }
  }, []);

  const cancelRevealRaf = useCallback((code: string) => {
    const rafId = revealRafsRef.current.get(code);
    if (rafId !== undefined) {
      window.cancelAnimationFrame(rafId);
      revealRafsRef.current.delete(code);
    }
  }, []);

  const persistScratch = useCallback(
    (code: string) => {
      if (revealingCodesRef.current.has(code)) return;

      const strokes = strokesRef.current.get(code);
      if (!strokes || strokes.length === 0) {
        dirtyCodesRef.current.delete(code);
        return;
      }

      const rev = revisionRef.current.get(code) ?? 0;
      const encoded = encodeStrokesWithinCap(strokes);

      queryClient.setQueryData<AtlasResponseDto>(['atlas'], (prev) => {
        if (!prev) return prev;
        let changed = false;
        const nextCountries = prev.countries.map((country) => {
          if (country.code !== code || country.state !== 'UnderFoil') return country;
          if (country.strokes === encoded) return country;
          changed = true;
          return { ...country, strokes: encoded };
        });
        return changed ? { ...prev, countries: nextCountries } : prev;
      });

      void api.atlas
        .saveScratch(code, encoded)
        .then(() => {
          if (revisionRef.current.get(code) === rev) {
            dirtyCodesRef.current.delete(code);
          }
        })
        .catch(() => {
          // Keep country dirty so subsequent strokes or coin release retry cleanly.
        });
    },
    [queryClient]
  );

  const persistScratchRef = useRef(persistScratch);
  persistScratchRef.current = persistScratch;

  const scheduleThrottledSave = useCallback(
    (code: string) => {
      if (saveTimersRef.current.has(code)) return;
      const timerId = window.setTimeout(() => {
        saveTimersRef.current.delete(code);
        if (!unmountedRef.current) {
          persistScratchRef.current(code);
        }
      }, SCRATCH_SAVE_THROTTLE_MS);
      saveTimersRef.current.set(code, timerId);
    },
    []
  );

  const revealCountry = useCallback(
    (code: string) => {
      if (revealingCodesRef.current.has(code)) return;

      const prevAtlas = queryClient.getQueryData<AtlasResponseDto>(['atlas']);
      if (!prevAtlas) return;

      const target = prevAtlas.countries.find((c) => c.code === code);
      if (!target || target.state !== 'UnderFoil') return;

      const hadDirty = dirtyCodesRef.current.has(code);
      const prevCountryStrokes = target.strokes;
      const prevStrokes = strokesRef.current.get(code) ?? [];
      const prevProgress = progressRef.current.get(code) ?? 0;

      revealingCodesRef.current.add(code);
      clearSaveTimer(code);
      dirtyCodesRef.current.delete(code);

      let nextUnderFoil = Math.max(0, prevAtlas.underFoilCount - 1);
      queryClient.setQueryData<AtlasResponseDto>(['atlas'], (current) => {
        if (!current) return current;
        let updated = false;
        const nextCountries = current.countries.map((country) => {
          if (country.code !== code || country.state !== 'UnderFoil') return country;
          updated = true;
          return { ...country, state: 'Scratched' as const, strokes: null };
        });
        if (!updated) return current;
        nextUnderFoil = Math.max(0, current.underFoilCount - 1);
        return {
          ...current,
          scratchedCount: current.scratchedCount + 1,
          underFoilCount: nextUnderFoil,
          countries: nextCountries,
        };
      });
      setAtlasWaitingRef.current?.(nextUnderFoil);

      queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (current) => {
        if (!current) return current;
        let updated = false;
        const nextTrips = current.trips.map((trip) => {
          let tripChanged = false;
          const nextCountries = trip.countries.map((country) => {
            if (country.code !== code || country.state !== 'UnderFoil') {
              return country;
            }
            tripChanged = true;
            updated = true;
            return { ...country, state: 'Scratched' as const };
          });
          return tripChanged ? { ...trip, countries: nextCountries } : trip;
        });
        if (!updated) return current;
        return {
          ...current,
          scratchedCount: current.scratchedCount + 1,
          underFoilCount: Math.max(0, current.underFoilCount - 1),
          trips: nextTrips,
        };
      });

      if (reducedMotionRef.current) {
        if (strokesRef.current.has(code)) {
          const nextStrokes = new Map(strokesRef.current);
          nextStrokes.delete(code);
          strokesRef.current = nextStrokes;
          setStrokesByCode(nextStrokes);
        }
        if (progressRef.current.has(code)) {
          const nextProg = new Map(progressRef.current);
          nextProg.delete(code);
          progressRef.current = nextProg;
          setProgressByCode(nextProg);
        }
      } else {
        cancelRevealRaf(code);
        setRevealingAlphaByCode((prev) => {
          const next = new Map(prev);
          next.set(code, 1);
          return next;
        });

        const startTime =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        const step = (now: number) => {
          if (unmountedRef.current) return;
          const elapsed = now - startTime;
          const tFrac = Math.min(1, Math.max(0, elapsed / REVEAL_FADE_MS));
          if (tFrac >= 1) {
            revealRafsRef.current.delete(code);
            setRevealingAlphaByCode((prev) => {
              if (!prev.has(code)) return prev;
              const next = new Map(prev);
              next.delete(code);
              return next;
            });
            if (strokesRef.current.has(code)) {
              const nextStrokes = new Map(strokesRef.current);
              nextStrokes.delete(code);
              strokesRef.current = nextStrokes;
              setStrokesByCode(nextStrokes);
            }
            if (progressRef.current.has(code)) {
              const nextProg = new Map(progressRef.current);
              nextProg.delete(code);
              progressRef.current = nextProg;
              setProgressByCode(nextProg);
            }
            return;
          }

          setRevealingAlphaByCode((prev) => {
            const next = new Map(prev);
            next.set(code, 1 - tFrac);
            return next;
          });
          const rafId = window.requestAnimationFrame(step);
          revealRafsRef.current.set(code, rafId);
        };

        const rafId = window.requestAnimationFrame(step);
        revealRafsRef.current.set(code, rafId);
      }

      setJustRevealedCode(code);
      if (justRevealedTimerRef.current !== null) {
        window.clearTimeout(justRevealedTimerRef.current);
      }
      justRevealedTimerRef.current = window.setTimeout(() => {
        setJustRevealedCode((prev) => (prev === code ? null : prev));
        justRevealedTimerRef.current = null;
      }, JUST_REVEALED_MS);

      void api.atlas
        .reveal(code)
        .then(() => {
          revealingCodesRef.current.delete(code);
          void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
        })
        .catch(() => {
          revealingCodesRef.current.delete(code);
          cancelRevealRaf(code);

          if (hadDirty) {
            dirtyCodesRef.current.add(code);
          }

          if (!unmountedRef.current) {
            setRevealingAlphaByCode((prev) => {
              if (!prev.has(code)) return prev;
              const next = new Map(prev);
              next.delete(code);
              return next;
            });
            setJustRevealedCode((prev) => (prev === code ? null : prev));

            const restoredStrokes = new Map(strokesRef.current);
            if (prevStrokes.length > 0) {
              restoredStrokes.set(code, prevStrokes);
              const mask = getMask(code);
              if (mask) {
                const tracker = createMaskProgressTracker(mask);
                applyStrokesToMaskTracker(tracker, prevStrokes);
                progressTrackersRef.current.set(code, tracker);
              }
            } else {
              restoredStrokes.delete(code);
              progressTrackersRef.current.delete(code);
            }
            strokesRef.current = restoredStrokes;
            setStrokesByCode(restoredStrokes);

            const restoredProg = new Map(progressRef.current);
            if (prevProgress > 0) {
              restoredProg.set(code, prevProgress);
            } else {
              restoredProg.delete(code);
            }
            progressRef.current = restoredProg;
            setProgressByCode(restoredProg);
          }

          let restoredUnderFoil: number | undefined;
          queryClient.setQueryData<AtlasResponseDto>(['atlas'], (current) => {
            if (!current) return current;
            let rolledBack = false;
            const nextCountries = current.countries.map((country) => {
              if (country.code !== code || country.state !== 'Scratched') {
                return country;
              }
              rolledBack = true;
              return {
                ...country,
                state: 'UnderFoil' as const,
                strokes: prevCountryStrokes,
              };
            });
            if (!rolledBack) {
              restoredUnderFoil = current.underFoilCount;
              return current;
            }
            const nextUnderFoilCount = current.underFoilCount + 1;
            restoredUnderFoil = nextUnderFoilCount;
            return {
              ...current,
              scratchedCount: Math.max(0, current.scratchedCount - 1),
              underFoilCount: nextUnderFoilCount,
              countries: nextCountries,
            };
          });

          if (typeof restoredUnderFoil === 'number') {
            setAtlasWaitingRef.current?.(restoredUnderFoil);
          }
          void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
          pushToast({
            title: t('atlas.revealError'),
            tone: 'danger',
          });
        });
    },
    [cancelRevealRaf, clearSaveTimer, pushToast, queryClient, t]
  );

  const addScratchPoint = useCallback(
    (code: string, lng: number, lat: number, radiusDeg: number, isStart: boolean) => {
      if (revealingCodesRef.current.has(code)) return;

      const currentMap = strokesRef.current;
      const existing = currentMap.get(code) ?? [];
      let nextStrokes: AtlasStroke[];
      let prevPoint: [number, number] | null = null;
      let segRadius = radiusDeg;

      if (isStart || existing.length === 0) {
        nextStrokes = [...existing, { r: radiusDeg, p: [[lng, lat]] }];
      } else {
        const lastIdx = existing.length - 1;
        const lastStroke = existing[lastIdx];
        prevPoint = lastStroke.p.length > 0 ? lastStroke.p[lastStroke.p.length - 1] : null;
        segRadius = lastStroke.r;
        nextStrokes = [
          ...existing.slice(0, lastIdx),
          {
            r: lastStroke.r,
            p: [...lastStroke.p, [lng, lat]],
          },
        ];
      }

      const nextStrokesMap = new Map(currentMap);
      nextStrokesMap.set(code, nextStrokes);
      strokesRef.current = nextStrokesMap;
      setStrokesByCode(nextStrokesMap);

      dirtyCodesRef.current.add(code);
      revisionRef.current.set(code, (revisionRef.current.get(code) ?? 0) + 1);

      const mask = getMask(code);
      let nextProgress = 0;
      if (mask) {
        let tracker = progressTrackersRef.current.get(code);
        if (!tracker || tracker.mainlandMask !== mask) {
          tracker = createMaskProgressTracker(mask);
          nextProgress = applyStrokesToMaskTracker(tracker, nextStrokes);
          progressTrackersRef.current.set(code, tracker);
        } else {
          nextProgress = applySegmentToMaskTracker(tracker, prevPoint, [lng, lat], segRadius);
        }
      }
      const nextProgressMap = new Map(progressRef.current);
      nextProgressMap.set(code, nextProgress);
      progressRef.current = nextProgressMap;
      setProgressByCode(nextProgressMap);

      if (nextProgress >= REVEAL_PROGRESS_THRESHOLD) {
        clearSaveTimer(code);
        revealCountry(code);
        return;
      }

      scheduleThrottledSave(code);
    },
    [clearSaveTimer, getMask, revealCountry, scheduleThrottledSave]
  );

  const flushScratch = useCallback(
    (code: string) => {
      clearSaveTimer(code);
      if (revealingCodesRef.current.has(code)) return;
      if (!dirtyCodesRef.current.has(code)) return;
      persistScratch(code);
    },
    [clearSaveTimer, persistScratch]
  );

  // Flush any dirty scratches and clean up timers/RAFs on unmount.
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;

      for (const timerId of saveTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      saveTimersRef.current.clear();

      for (const rafId of revealRafsRef.current.values()) {
        window.cancelAnimationFrame(rafId);
      }
      revealRafsRef.current.clear();

      if (justRevealedTimerRef.current !== null) {
        window.clearTimeout(justRevealedTimerRef.current);
        justRevealedTimerRef.current = null;
      }

      for (const code of Array.from(dirtyCodesRef.current)) {
        if (!revealingCodesRef.current.has(code)) {
          persistScratchRef.current(code);
        }
      }
    };
  }, []);

  const countries = atlasQuery.data?.countries ?? EMPTY_COUNTRIES;
  const routes = atlasQuery.data?.routes ?? EMPTY_ROUTES;

  const countriesByCode = useMemo(() => {
    const map = new Map<string, AtlasCountryDto>();
    for (const country of countries) {
      map.set(country.code, country);
    }
    return map;
  }, [countries]);

  const underFoilCodes = useMemo(
    () => countries.filter((c) => c.state === 'UnderFoil').map((c) => c.code),
    [countries]
  );

  const retry = useCallback(() => {
    void atlasQuery.refetch();
    void countriesQuery.refetch();
  }, [atlasQuery, countriesQuery]);

  return {
    atlas: atlasQuery.data,
    dataset: countriesQuery.data,
    config: configQuery.data,
    countries,
    countriesByCode,
    underFoilCodes,
    routes,
    scratchedCount: atlasQuery.data?.scratchedCount ?? 0,
    underFoilCount: atlasQuery.data?.underFoilCount ?? 0,
    plannedCount: atlasQuery.data?.plannedCount ?? 0,
    strokesByCode,
    progressByCode,
    revealingAlphaByCode,
    justRevealedCode,
    isLoading: atlasQuery.isLoading || countriesQuery.isLoading,
    isError: atlasQuery.isError || countriesQuery.isError,
    retry,
    addScratchPoint,
    flushScratch,
    revealCountry,
  };
}
