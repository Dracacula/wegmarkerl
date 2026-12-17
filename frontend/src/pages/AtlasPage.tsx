import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Globe2 } from 'lucide-react';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { Button, Skeleton } from '@/components/ui';
import { getAppLocale } from '@/i18n';
import {
  AtlasMap,
  type AtlasMapHandle,
  type AtlasViewportSnapshot,
} from '@/components/atlas/AtlasMap';
import { AtlasOverlays } from '@/components/atlas/AtlasOverlays';
import { ScratchCoin } from '@/components/atlas/ScratchCoin';
import { useAtlas } from '@/components/atlas/useAtlas';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  return reduced;
}

export function AtlasPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const reducedMotion = usePrefersReducedMotion();

  const locale = i18n.language || getAppLocale();

  const {
    dataset,
    config,
    countries,
    countriesByCode,
    underFoilCodes,
    routes,
    underFoilCount,
    strokesByCode,
    progressByCode,
    revealingAlphaByCode,
    justRevealedCode,
    isLoading,
    isError,
    retry,
    addScratchPoint,
    flushScratch,
    revealCountry,
  } = useAtlas({ reducedMotion });

  const mapRef = useRef<AtlasMapHandle | null>(null);
  const nextWaitingIdxRef = useRef(0);
  const [viewport, setViewport] = useState<AtlasViewportSnapshot | null>(null);
  const [usingFallbackStyle, setUsingFallbackStyle] = useState(false);

  const focusParam = searchParams.get('focus');
  const [pendingFocusCountry, setPendingFocusCountry] = useState<string | null>(
    focusParam ? focusParam.toUpperCase() : null
  );

  useEffect(() => {
    if (focusParam) {
      setPendingFocusCountry(focusParam.toUpperCase());
    }
  }, [focusParam]);

  const handleOpenJournal = useCallback(
    (targetTripId?: string) => {
      if (targetTripId) {
        navigate(`/journal/${encodeURIComponent(targetTripId)}`);
      } else {
        navigate('/journal');
      }
    },
    [navigate]
  );

  const handleFocusCountryHandled = useCallback(() => {
    setPendingFocusCountry(null);
    if (searchParams.has('focus')) {
      const next = new URLSearchParams(searchParams);
      next.delete('focus');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleFlyToCountry = useCallback((code: string) => {
    mapRef.current?.flyToCountry(code);
  }, []);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut();
  }, []);

  const handleHitTest = useCallback(
    (clientX: number, clientY: number, coinRadiusPx: number) =>
      mapRef.current?.hitTestCoin(clientX, clientY, coinRadiusPx) ?? null,
    []
  );

  const activeScratchableCode =
    viewport?.activeScratchableCode &&
    countriesByCode.get(viewport.activeScratchableCode)?.state === 'UnderFoil'
      ? viewport.activeScratchableCode
      : null;

  const activeProgress = activeScratchableCode
    ? (progressByCode.get(activeScratchableCode) ?? 0)
    : 0;

  const handleTapNextWaiting = useCallback(() => {
    if (underFoilCodes.length === 0) return;

    let targetIndex = nextWaitingIdxRef.current % underFoilCodes.length;
    if (
      activeScratchableCode &&
      underFoilCodes.length > 1 &&
      underFoilCodes[targetIndex] === activeScratchableCode
    ) {
      targetIndex = (targetIndex + 1) % underFoilCodes.length;
    }
    const targetCode = underFoilCodes[targetIndex];
    nextWaitingIdxRef.current = (targetIndex + 1) % underFoilCodes.length;
    mapRef.current?.flyToCountry(targetCode);
  }, [activeScratchableCode, underFoilCodes]);

  const underFoilPins = useMemo(
    () =>
      (viewport?.underFoilPins ?? []).filter(
        (pin) => countriesByCode.get(pin.code)?.state === 'UnderFoil'
      ),
    [viewport, countriesByCode]
  );

  const stampPins = useMemo(
    () =>
      (viewport?.stampPins ?? []).filter(
        (pin) => countriesByCode.get(pin.code)?.state === 'Scratched'
      ),
    [viewport, countriesByCode]
  );

  return (
    <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
      <AppHeader
        leading={<BrandMark to="/" />}
        trailing={<SettingsMenu showLogout />}
      />

      <main
        className="flex-1 min-h-0 relative overflow-hidden bg-[var(--canvas)]"
        style={{ backgroundImage: 'var(--contour-pattern)' }}
      >
        {isLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6">
            <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
              <Globe2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-[var(--ink-secondary)]">
              {t('atlas.loading')}
            </p>
            <Skeleton className="h-2.5 w-44 rounded-full" />
          </div>
        ) : isError || !dataset ? (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--elevation-card)] p-6 text-center space-y-3">
              <div className="mx-auto h-11 w-11 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] inline-flex items-center justify-center">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {t('atlas.loadError')}
              </p>
              <Button variant="primary" size="sm" onClick={retry}>
                {t('atlas.retry')}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <AtlasMap
              ref={mapRef}
              config={config}
              dataset={dataset}
              countries={countries}
              routes={routes}
              strokesByCode={strokesByCode}
              progressByCode={progressByCode}
              revealingAlphaByCode={revealingAlphaByCode}
              locale={locale}
              rubHintText={t('atlas.rubToScratch')}
              reducedMotion={reducedMotion}
              focusCountryCode={pendingFocusCountry}
              onFocusCountryHandled={handleFocusCountryHandled}
              onViewportChange={setViewport}
              onCountryClick={handleFlyToCountry}
              onFallbackUsed={setUsingFallbackStyle}
            />

            <AtlasOverlays
              countriesByCode={countriesByCode}
              underFoilPins={underFoilPins}
              stampPins={stampPins}
              activeScratchableCode={activeScratchableCode}
              activeProgress={activeProgress}
              justRevealedCode={justRevealedCode}
              usingFallbackStyle={usingFallbackStyle}
              locale={locale}
              reducedMotion={reducedMotion}
              onFlyToCountry={handleFlyToCountry}
              onRevealCountry={revealCountry}
              onOpenJournal={handleOpenJournal}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
            />

            <ScratchCoin
              waitingCount={underFoilCount}
              locale={locale}
              reducedMotion={reducedMotion}
              onHitTest={handleHitTest}
              onScratchPoint={addScratchPoint}
              onScratchEnd={flushScratch}
              onTapNextWaiting={handleTapNextWaiting}
            />
          </>
        )}
      </main>
    </div>
  );
}

export default AtlasPage;
