import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { getAppLocale } from '@/i18n';
import { journalPath } from '@/lib/routes';
import { usePrefersReducedMotion } from '@/lib/useMediaQuery';
import {
  AtlasMap,
  type AtlasMapHandle,
  type AtlasViewportSnapshot,
} from '@/components/atlas/AtlasMap';
import { AtlasOverlays } from '@/components/atlas/AtlasOverlays';
import { ScratchCoin } from '@/components/atlas/ScratchCoin';
import { useAtlas } from '@/components/atlas/useAtlas';
import { AtlasLoadError, AtlasLoading } from './atlas/AtlasStatus';
import { pickNextWaiting, pinsInState } from './atlas/atlasViewRules';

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

  const focusCountry = searchParams.get('focus')?.toUpperCase() || null;

  const handleOpenJournal = useCallback(
    (targetTripId?: string) => {
      navigate(journalPath(targetTripId));
    },
    [navigate]
  );

  const handleFocusCountryHandled = useCallback(() => {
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
    const next = pickNextWaiting(underFoilCodes, nextWaitingIdxRef.current, activeScratchableCode);
    if (!next) return;
    nextWaitingIdxRef.current = next.cursor;
    mapRef.current?.flyToCountry(next.code);
  }, [activeScratchableCode, underFoilCodes]);

  const underFoilPins = useMemo(
    () => pinsInState(viewport?.underFoilPins ?? [], countriesByCode, 'UnderFoil'),
    [viewport, countriesByCode]
  );

  const stampPins = useMemo(
    () => pinsInState(viewport?.stampPins ?? [], countriesByCode, 'Scratched'),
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
          <AtlasLoading />
        ) : isError || !dataset ? (
          <AtlasLoadError onRetry={retry} />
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
              focusCountryCode={focusCountry}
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
