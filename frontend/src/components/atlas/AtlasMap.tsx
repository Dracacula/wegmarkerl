import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import maplibregl from 'maplibre-gl';
import { useTranslation } from 'react-i18next';
import type {
  AtlasCountryDto,
  AtlasCountryState,
  AtlasTripRouteDto,
  PublicConfigDto,
} from '@/lib/types';
import { api } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import {
  areaMaxZoom,
  buildTileSource,
  buildViewportUrl,
  googleAttributionOptions,
  googleZoomToMapZoom,
  sanitizeAttribution,
  type MaxZoomRect,
} from '@/components/map/mapSource';
import { attachMissingStyleImageFallback } from '@/components/map/pmtilesStyle';
import type { BBox, CountriesDataset, CountryGeometry } from './countriesData';
import type { AtlasStroke } from './atlasStrokes';
import {
  angularRadiusForScreenPx,
  estimateFittedZoom,
  fitBoundsForMainland,
  getCountryName,
  globeHorizonCos,
  isPointInCountry,
  isPointOnFrontHemisphere,
  usableScratchZoom,
} from './atlasMath';
import {
  renderAtlasCanvas,
  resetFoilRendererCaches,
  type GlobeProjectorTransform,
} from './foilRenderer';
import {
  ATLAS_BASE_COUNTRIES_SOURCE_ID,
  ATLAS_COUNTRIES_SOURCE_ID,
  buildPlainOutlineStyle,
  buildPrimaryAtlasStyle,
  syncAtlasCountryLayers,
} from './atlasMapStyle';

const GOOGLE_LOGO_LIGHT = '/google-maps-logo-light-outline.svg';
const GOOGLE_LOGO_DARK = '/google-maps-logo-dark-outline.svg';

const DEFAULT_CENTER: [number, number] = [14, 47];
const DEFAULT_ZOOM = 1.8;
const FALLBACK_TIMEOUT_MS = 5000;
const VIEWPORT_REFRESH_DEBOUNCE_MS = 400;
const FLY_DURATION_MS = 1100;
const ZOOM_STEP_DURATION_MS = 260;
const FLY_MAX_ZOOM = 10;
const FLY_PADDING = { top: 88, bottom: 108, left: 64, right: 64 } as const;
const SNAPSHOT_PIXEL_EPSILON = 0.5;
const SNAPSHOT_ZOOM_EPSILON = 0.005;
const UNPROJECT_ROUNDTRIP_EPSILON_PX = 2.5;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface ProjectedUnderFoilPin {
  code: string;
  x: number;
  y: number;
  canScratch: boolean;
  screenWidth: number;
}

export interface ProjectedStampPin {
  code: string;
  x: number;
  y: number;
  screenWidth: number;
}

export interface AtlasViewportSnapshot {
  width: number;
  height: number;
  zoom: number;
  underFoilPins: ProjectedUnderFoilPin[];
  stampPins: ProjectedStampPin[];
  activeScratchableCode: string | null;
}

export interface AtlasHitTestResult {
  lng: number;
  lat: number;
  underFoilCode: string | null;
  canScratch: boolean;
  radiusDeg: number;
}

export interface AtlasMapHandle {
  flyToCountry: (code: string) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  hitTestCoin: (
    clientX: number,
    clientY: number,
    coinRadiusPx: number
  ) => AtlasHitTestResult | null;
}

export interface AtlasMapProps {
  config?: PublicConfigDto;
  dataset: CountriesDataset;
  countries: readonly AtlasCountryDto[];
  routes: readonly AtlasTripRouteDto[];
  strokesByCode: ReadonlyMap<string, readonly AtlasStroke[]>;
  progressByCode: ReadonlyMap<string, number>;
  revealingAlphaByCode: ReadonlyMap<string, number>;
  locale: string;
  rubHintText: string;
  reducedMotion: boolean;
  focusCountryCode?: string | null;
  onFocusCountryHandled?: () => void;
  onViewportChange?: (snapshot: AtlasViewportSnapshot) => void;
  onCountryClick?: (code: string) => void;
  onFallbackUsed?: (used: boolean) => void;
}

function bboxArea(bbox: BBox): number {
  return Math.max(0, bbox[2] - bbox[0]) * Math.max(0, bbox[3] - bbox[1]);
}

function isLngInBBox(lng: number, west: number, east: number): boolean {
  if (lng >= west && lng <= east) return true;
  if (lng + 360 >= west && lng + 360 <= east) return true;
  if (lng - 360 >= west && lng - 360 <= east) return true;
  return false;
}

function isCenterInsideBBox(
  bbox: BBox,
  centerLng: number,
  centerLat: number
): boolean {
  const [west, south, east, north] = bbox;
  return (
    centerLat >= south &&
    centerLat <= north &&
    isLngInBBox(centerLng, west, east)
  );
}

/**
 * Computes a sensible initial globe center and zoom focusing on the user's
 * waiting countries first, then scratched, then planned, falling back to Europe.
 */
function computeInitialCamera(
  countries: readonly AtlasCountryDto[],
  dataset: CountriesDataset
): { center: [number, number]; zoom: number } {
  const pickGeoms = (state: AtlasCountryState): CountryGeometry[] => {
    const out: CountryGeometry[] = [];
    for (const c of countries) {
      if (c.state !== state) continue;
      const geom = dataset.byCode.get(c.code);
      if (geom) out.push(geom);
    }
    return out;
  };

  let targets = pickGeoms('UnderFoil');
  if (targets.length === 0) targets = pickGeoms('Scratched');
  if (targets.length === 0) targets = pickGeoms('Planned');

  if (targets.length === 0) {
    return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
  }

  if (targets.length === 1) {
    const [lng, lat] = targets[0].label;
    return {
      center: [
        Number.isFinite(lng) ? lng : DEFAULT_CENTER[0],
        Number.isFinite(lat) ? Math.max(-65, Math.min(70, lat)) : DEFAULT_CENTER[1],
      ],
      zoom: 2.2,
    };
  }

  // Average unit vectors on the sphere so antimeridian spreads do not bias toward 0 deg.
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const geom of targets) {
    const [lng, lat] = geom.label;
    const latRad = lat * DEG_TO_RAD;
    const lngRad = lng * DEG_TO_RAD;
    const cosLat = Math.cos(latRad);
    sx += cosLat * Math.cos(lngRad);
    sy += cosLat * Math.sin(lngRad);
    sz += Math.sin(latRad);
  }

  const len = Math.hypot(sx, sy, sz);
  if (len < 1e-6) {
    return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
  }

  const avgLng = Math.atan2(sy, sx) * RAD_TO_DEG;
  const avgLat = Math.asin(Math.max(-1, Math.min(1, sz / len))) * RAD_TO_DEG;
  return {
    center: [avgLng, Math.max(-60, Math.min(65, avgLat))],
    zoom: DEFAULT_ZOOM,
  };
}

function getMapTransform(map: maplibregl.Map): GlobeProjectorTransform | undefined {
  return (map as unknown as { transform?: GlobeProjectorTransform }).transform;
}

function isMapLocationVisible(
  map: maplibregl.Map,
  lng: number,
  lat: number,
  centerLng: number,
  centerLat: number,
  horizonCos: number
): boolean {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  const transform = getMapTransform(map);
  if (
    transform &&
    typeof transform.isLocationOccluded === 'function' &&
    transform.isGlobeRendering !== false
  ) {
    return !transform.isLocationOccluded({ lng, lat });
  }
  return isPointOnFrontHemisphere(lng, lat, centerLng, centerLat, horizonCos);
}

function isPointOnGlobeSurface(
  map: maplibregl.Map,
  x: number,
  y: number,
  lng: number,
  lat: number
): boolean {
  const transform = getMapTransform(map);
  if (
    transform &&
    typeof transform.isPointOnMapSurface === 'function' &&
    transform.isGlobeRendering !== false &&
    !transform.isPointOnMapSurface({ x, y })
  ) {
    return false;
  }
  const projected = map.project([lng, lat]);
  if (
    !projected ||
    !Number.isFinite(projected.x) ||
    !Number.isFinite(projected.y)
  ) {
    return false;
  }
  return Math.hypot(projected.x - x, projected.y - y) <= UNPROJECT_ROUNDTRIP_EPSILON_PX;
}

/**
 * Estimates a country's horizontal screen span in pixels while clamping wide
 * longitudinal chords so antimeridian or horizon-straddling bboxes stay finite.
 */
function estimateCountryScreenWidth(
  map: maplibregl.Map,
  mainlandBbox: BBox,
  centerLng: number,
  centerLat: number,
  horizonCos: number
): number {
  const [west, south, east, north] = mainlandBbox;
  const midLat = (south + north) / 2;
  const midLng = (west + east) / 2;
  const spanLng = Math.max(0.01, east - west);

  if (
    spanLng <= 60 &&
    isMapLocationVisible(map, west, midLat, centerLng, centerLat, horizonCos) &&
    isMapLocationVisible(map, east, midLat, centerLng, centerLat, horizonCos)
  ) {
    const pWest = map.project([west, midLat]);
    const pEast = map.project([east, midLat]);
    const dist = Math.hypot(pEast.x - pWest.x, pEast.y - pWest.y);
    return Number.isFinite(dist) ? dist : 0;
  }

  // Sample a safe local chord around the midpoint and extrapolate proportionally.
  const sampleSpan = Math.min(spanLng, 16);
  const half = sampleSpan / 2;
  const pLeft = map.project([midLng - half, midLat]);
  const pRight = map.project([midLng + half, midLat]);
  const samplePx = Math.hypot(pRight.x - pLeft.x, pRight.y - pLeft.y);
  const scaled = samplePx * (spanLng / sampleSpan);
  return Number.isFinite(scaled) ? scaled : 0;
}

function snapshotsRoughlyEqual(
  a: AtlasViewportSnapshot | null,
  b: AtlasViewportSnapshot
): boolean {
  if (!a) return false;
  if (
    a.width !== b.width ||
    a.height !== b.height ||
    a.activeScratchableCode !== b.activeScratchableCode ||
    Math.abs(a.zoom - b.zoom) > SNAPSHOT_ZOOM_EPSILON ||
    a.underFoilPins.length !== b.underFoilPins.length ||
    a.stampPins.length !== b.stampPins.length
  ) {
    return false;
  }

  for (let i = 0; i < a.underFoilPins.length; i++) {
    const pa = a.underFoilPins[i];
    const pb = b.underFoilPins[i];
    if (
      pa.code !== pb.code ||
      pa.canScratch !== pb.canScratch ||
      Math.abs(pa.x - pb.x) > SNAPSHOT_PIXEL_EPSILON ||
      Math.abs(pa.y - pb.y) > SNAPSHOT_PIXEL_EPSILON ||
      Math.abs(pa.screenWidth - pb.screenWidth) > SNAPSHOT_PIXEL_EPSILON
    ) {
      return false;
    }
  }

  for (let i = 0; i < a.stampPins.length; i++) {
    const sa = a.stampPins[i];
    const sb = b.stampPins[i];
    if (
      sa.code !== sb.code ||
      Math.abs(sa.x - sb.x) > SNAPSHOT_PIXEL_EPSILON ||
      Math.abs(sa.y - sb.y) > SNAPSHOT_PIXEL_EPSILON ||
      Math.abs(sa.screenWidth - sb.screenWidth) > SNAPSHOT_PIXEL_EPSILON
    ) {
      return false;
    }
  }

  return true;
}

function isAtlasOverlaySourceError(event: unknown): boolean {
  if (!event || typeof event !== 'object') return false;
  const sourceId = (event as { sourceId?: unknown }).sourceId;
  return (
    sourceId === ATLAS_COUNTRIES_SOURCE_ID ||
    sourceId === ATLAS_BASE_COUNTRIES_SOURCE_ID
  );
}

export const AtlasMap = forwardRef<AtlasMapHandle, AtlasMapProps>(function AtlasMap(
  {
    config,
    dataset,
    countries,
    routes,
    strokesByCode,
    progressByCode,
    revealingAlphaByCode,
    locale,
    rubHintText,
    reducedMotion,
    focusCountryCode,
    onFocusCountryHandled,
    onViewportChange,
    onCountryClick,
    onFallbackUsed,
  },
  ref
) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const styleReadyRef = useRef(false);
  const mapLoadedRef = useRef(false);
  const fallbackTriggeredRef = useRef(false);
  const lastSnapshotRef = useRef<AtlasViewportSnapshot | null>(null);
  const pendingFlyCodeRef = useRef<string | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);

  const tileLang: 'de' | 'en' = locale.toLowerCase().startsWith('de') ? 'de' : 'en';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const rawTileSource = buildTileSource(config, tileLang, undefined, origin);
  const {
    isGoogle: tileIsGoogle,
    isVector: tileIsVector,
    isPmTiles: tileIsPmTiles,
    tileUrl,
    attribution: tileAttribution,
    maxZoom: tileMaxZoom,
  } = rawTileSource;

  const tileSource = useMemo(
    () => ({
      isGoogle: tileIsGoogle,
      isVector: tileIsVector,
      ...(tileIsPmTiles ? { isPmTiles: true } : {}),
      tileUrl,
      attribution: tileAttribution,
      maxZoom: tileMaxZoom,
    }),
    [tileIsGoogle, tileIsVector, tileIsPmTiles, tileUrl, tileAttribution, tileMaxZoom]
  );

  // Derived country indices for O(1) lookup and area-sorted hit testing.
  const derived = useMemo(() => {
    const stateByCode = new Map<string, AtlasCountryState>();
    const scratchedCodes: string[] = [];
    const underFoilCodes: string[] = [];
    const underFoilGeoms: CountryGeometry[] = [];
    const countryLabelByCode = new Map<string, string>();

    for (const c of countries) {
      stateByCode.set(c.code, c.state);
      countryLabelByCode.set(c.code, getCountryName(c.code, locale));
      if (c.state === 'Scratched') {
        scratchedCodes.push(c.code);
      } else if (c.state === 'UnderFoil') {
        underFoilCodes.push(c.code);
        const geom = dataset.byCode.get(c.code);
        if (geom) underFoilGeoms.push(geom);
      }
    }

    // Smallest bbox area first so enclaves and small neighbors match before larger surroundings.
    underFoilGeoms.sort((a, b) => bboxArea(a.bbox) - bboxArea(b.bbox));

    return {
      stateByCode,
      scratchedCodes,
      underFoilCodes,
      underFoilGeoms,
      countryLabelByCode,
    };
  }, [countries, dataset, locale]);

  // Keep latest render/callback state in refs so MapLibre event listeners stay stable.
  const datasetRef = useRef(dataset);
  datasetRef.current = dataset;

  const tileSourceRef = useRef(tileSource);
  tileSourceRef.current = tileSource;

  const derivedRef = useRef(derived);
  derivedRef.current = derived;

  const routesRef = useRef(routes);
  routesRef.current = routes;

  const strokesByCodeRef = useRef(strokesByCode);
  strokesByCodeRef.current = strokesByCode;

  const progressByCodeRef = useRef(progressByCode);
  progressByCodeRef.current = progressByCode;

  const revealingAlphaByCodeRef = useRef(revealingAlphaByCode);
  revealingAlphaByCodeRef.current = revealingAlphaByCode;

  const rubHintTextRef = useRef(rubHintText);
  rubHintTextRef.current = rubHintText;

  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const onCountryClickRef = useRef(onCountryClick);
  onCountryClickRef.current = onCountryClick;

  const onFallbackUsedRef = useRef(onFallbackUsed);
  onFallbackUsedRef.current = onFallbackUsed;

  const onFocusCountryHandledRef = useRef(onFocusCountryHandled);
  onFocusCountryHandledRef.current = onFocusCountryHandled;

  const executeFlyToCountry = useCallback((map: maplibregl.Map, code: string) => {
    const country = datasetRef.current.byCode.get(code);
    if (!country) return;
    map.fitBounds(fitBoundsForMainland(country.mainlandBbox), {
      padding: FLY_PADDING,
      maxZoom: Math.min(FLY_MAX_ZOOM, tileSourceRef.current.maxZoom),
      duration: reducedMotionRef.current ? 0 : FLY_DURATION_MS,
    });
  }, []);

  const initialCameraRef = useRef<{ center: [number, number]; zoom: number } | null>(null);
  if (!initialCameraRef.current) {
    initialCameraRef.current = computeInitialCamera(countries, dataset);
  }

  const renderFrameAndSnapshot = useCallback((map: maplibregl.Map) => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container) return;

    const width = container.clientWidth || canvas?.width || 0;
    const height = container.clientHeight || canvas?.height || 0;
    const center = map.getCenter();
    const zoom = map.getZoom();
    const horizonCos = globeHorizonCos(
      zoom,
      center.lat,
      height || 720,
      getMapTransform(map)?.cameraToCenterDistance
    );

    const currentDataset = datasetRef.current;
    const { scratchedCodes, underFoilCodes, countryLabelByCode } = derivedRef.current;

    const underFoilPins: ProjectedUnderFoilPin[] = [];
    const scratchableCodes = new Set<string>();
    const marginX = Math.max(80, width * 0.15);
    const marginY = Math.max(80, height * 0.15);

    let activeScratchableCode: string | null = null;
    let bestDistSq = Infinity;
    const centerX = width / 2;
    const centerY = height / 2;

    for (const code of underFoilCodes) {
      const geom = currentDataset.byCode.get(code);
      if (!geom) continue;
      if (
        !isMapLocationVisible(
          map,
          geom.label[0],
          geom.label[1],
          center.lng,
          center.lat,
          horizonCos
        )
      ) {
        continue;
      }

      const pt = map.project(geom.label);
      const fittedZoom = estimateFittedZoom(
        geom.mainlandBbox,
        width || 800,
        height || 600
      );
      const canScratch = zoom >= usableScratchZoom(fittedZoom);
      if (canScratch) {
        scratchableCodes.add(code);
      }

      const screenWidth = estimateCountryScreenWidth(
        map,
        geom.mainlandBbox,
        center.lng,
        center.lat,
        horizonCos
      );

      underFoilPins.push({
        code,
        x: pt.x,
        y: pt.y,
        canScratch,
        screenWidth,
      });

      if (canScratch) {
        const inViewport =
          pt.x >= -marginX &&
          pt.x <= width + marginX &&
          pt.y >= -marginY &&
          pt.y <= height + marginY;
        const centerInside = isCenterInsideBBox(
          geom.mainlandBbox,
          center.lng,
          center.lat
        );
        if (inViewport || centerInside) {
          const dx = pt.x - centerX;
          const dy = pt.y - centerY;
          const distSq = dx * dx + dy * dy;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            activeScratchableCode = code;
          }
        }
      }
    }

    const stampPins: ProjectedStampPin[] = [];
    for (const code of scratchedCodes) {
      const geom = currentDataset.byCode.get(code);
      if (!geom) continue;
      if (
        !isMapLocationVisible(
          map,
          geom.label[0],
          geom.label[1],
          center.lng,
          center.lat,
          horizonCos
        )
      ) {
        continue;
      }
      const pt = map.project(geom.label);
      const screenWidth = estimateCountryScreenWidth(
        map,
        geom.mainlandBbox,
        center.lng,
        center.lat,
        horizonCos
      );
      stampPins.push({
        code,
        x: pt.x,
        y: pt.y,
        screenWidth,
      });
    }

    if (canvas) {
      renderAtlasCanvas(canvas, {
        projector: map,
        dataset: currentDataset,
        scratchedCodes,
        underFoilCodes,
        revealingAlphaByCode: revealingAlphaByCodeRef.current,
        strokesByCode: strokesByCodeRef.current,
        routes: routesRef.current,
        isDark: isDarkRef.current,
        focusedUnderFoilCode: activeScratchableCode,
        countryLabelByCode,
        rubHintText: rubHintTextRef.current,
        progressByCode: progressByCodeRef.current,
        scratchableCodes,
      });
    }

    const snapshot: AtlasViewportSnapshot = {
      width,
      height,
      zoom,
      underFoilPins,
      stampPins,
      activeScratchableCode,
    };

    if (!snapshotsRoughlyEqual(lastSnapshotRef.current, snapshot)) {
      lastSnapshotRef.current = snapshot;
      onViewportChangeRef.current?.(snapshot);
    }
  }, []);

  // Initialize MapLibre globe instance whenever the tile source identity changes.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    styleReadyRef.current = false;
    mapLoadedRef.current = false;
    fallbackTriggeredRef.current = false;
    lastSnapshotRef.current = null;
    setMapReady(false);
    setUsedFallback(false);

    const primaryStyle = buildPrimaryAtlasStyle(tileSource, isDarkRef.current, {
      lang: tileLang,
      origin,
      hasLocalFonts: config?.hasLocalTileFonts,
    });
    const initialCam = initialCameraRef.current ?? {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    };

    const map = new maplibregl.Map({
      container,
      style: primaryStyle,
      center: initialCam.center,
      zoom: initialCam.zoom,
      minZoom: 1.0,
      maxZoom: Math.min(18, tileSource.maxZoom),
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false,
    });

    map.touchZoomRotate?.disableRotation?.();
    map.keyboard?.disableRotation?.();

    let primaryAttributionControl: maplibregl.AttributionControl | null = null;
    if (!tileSource.isGoogle) {
      primaryAttributionControl = new maplibregl.AttributionControl(
        tileSource.isVector
          ? { compact: true, customAttribution: tileSource.attribution }
          : { compact: true }
      );
      map.addControl(primaryAttributionControl, 'top-left');
    }

    mapRef.current = map;

    const activateFallback = () => {
      if (fallbackTriggeredRef.current || disposed) return;
      fallbackTriggeredRef.current = true;
      styleReadyRef.current = false;
      window.clearTimeout(fallbackTimer);
      if (primaryAttributionControl) {
        map.removeControl(primaryAttributionControl);
        primaryAttributionControl = null;
      }
      setUsedFallback(true);
      onFallbackUsedRef.current?.(true);
      map.setStyle(buildPlainOutlineStyle(datasetRef.current, isDarkRef.current));
    };

    const fallbackTimer = window.setTimeout(() => {
      if (!mapLoadedRef.current && !fallbackTriggeredRef.current) {
        activateFallback();
      }
    }, FALLBACK_TIMEOUT_MS);

    const applyGlobeAndLayers = () => {
      if (disposed) return;
      if (typeof map.setProjection === 'function') {
        map.setProjection({ type: 'globe' });
      }
      syncAtlasCountryLayers(
        map,
        datasetRef.current,
        derivedRef.current.stateByCode,
        isDarkRef.current
      );
      renderFrameAndSnapshot(map);
    };

    const flushPendingFly = () => {
      const pending = pendingFlyCodeRef.current;
      if (!pending || disposed) return;
      pendingFlyCodeRef.current = null;
      executeFlyToCountry(map, pending);
      onFocusCountryHandledRef.current?.();
    };

    const handleStyleLoad = () => {
      if (disposed) return;
      styleReadyRef.current = true;
      applyGlobeAndLayers();
      flushPendingFly();
    };

    const handleLoad = () => {
      if (disposed) return;
      styleReadyRef.current = true;
      mapLoadedRef.current = true;
      window.clearTimeout(fallbackTimer);
      if (!fallbackTriggeredRef.current) {
        onFallbackUsedRef.current?.(false);
      }
      setMapReady(true);
      applyGlobeAndLayers();
      flushPendingFly();
    };

    const handleError = (event: unknown) => {
      if (disposed || fallbackTriggeredRef.current || mapLoadedRef.current) {
        return;
      }
      if (isAtlasOverlaySourceError(event)) {
        return;
      }
      activateFallback();
    };

    const handleRender = () => {
      if (disposed) return;
      renderFrameAndSnapshot(map);
    };

    const handleClick = (event: maplibregl.MapMouseEvent) => {
      if (disposed || !event?.lngLat) return;
      let { lng, lat } = event.lngLat;
      if (
        event.point &&
        Number.isFinite(event.point.x) &&
        Number.isFinite(event.point.y)
      ) {
        const unprojected = map.unproject([event.point.x, event.point.y]);
        if (
          unprojected &&
          Number.isFinite(unprojected.lng) &&
          Number.isFinite(unprojected.lat)
        ) {
          lng = unprojected.lng;
          lat = unprojected.lat;
        }
        if (!isPointOnGlobeSurface(map, event.point.x, event.point.y, lng, lat)) {
          return;
        }
      }
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      const center = map.getCenter();
      const zoom = map.getZoom();
      const height = container.clientHeight || canvasRef.current?.height || 720;
      const horizonCos = globeHorizonCos(
        zoom,
        center.lat,
        height,
        getMapTransform(map)?.cameraToCenterDistance
      );
      if (
        !isMapLocationVisible(map, lng, lat, center.lng, center.lat, horizonCos)
      ) {
        return;
      }
      for (const geom of derivedRef.current.underFoilGeoms) {
        if (isPointInCountry(geom, lng, lat)) {
          onCountryClickRef.current?.(geom.code);
          return;
        }
      }
    };

    const detachMissingImage = attachMissingStyleImageFallback(map);

    map.on('style.load', handleStyleLoad);
    map.on('load', handleLoad);
    map.on('error', handleError);
    map.on('render', handleRender);
    map.on('click', handleClick);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (disposed) return;
        map.resize();
        // Repaint the WebGL map synchronously so the foil never sits on a stale
        // (pre-resize) map frame; the render event then redraws the overlay too.
        if (typeof map.redraw === 'function') {
          map.redraw();
        } else {
          renderFrameAndSnapshot(map);
        }
      });
      resizeObserver.observe(container);
    }

    return () => {
      disposed = true;
      window.clearTimeout(fallbackTimer);
      resizeObserver?.disconnect();
      detachMissingImage();
      if (primaryAttributionControl) {
        map.removeControl(primaryAttributionControl);
        primaryAttributionControl = null;
      }
      map.off('style.load', handleStyleLoad);
      map.off('load', handleLoad);
      map.off('error', handleError);
      map.off('render', handleRender);
      map.off('click', handleClick);
      map.remove();
      resetFoilRendererCaches();
      if (mapRef.current === map) {
        mapRef.current = null;
      }
      styleReadyRef.current = false;
      mapLoadedRef.current = false;
    };
  }, [tileSource, renderFrameAndSnapshot, executeFlyToCountry]);

  // Fly to a requested country code (e.g. from the Travel Journal under-foil CTA).
  useEffect(() => {
    if (!focusCountryCode) return;
    const map = mapRef.current;
    if (map && styleReadyRef.current) {
      pendingFlyCodeRef.current = null;
      executeFlyToCountry(map, focusCountryCode);
      onFocusCountryHandledRef.current?.();
    } else {
      pendingFlyCodeRef.current = focusCountryCode;
    }
  }, [focusCountryCode, executeFlyToCountry]);

  // Sync MapLibre country vector layers only when dataset, country states, or theme changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncAtlasCountryLayers(map, dataset, derived.stateByCode, isDark);
  }, [dataset, derived.stateByCode, isDark]);

  // Redraw canvas overlay directly without rebuilding GeoJSON or triggering a MapLibre repaint.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    renderFrameAndSnapshot(map);
  }, [
    dataset,
    derived,
    routes,
    strokesByCode,
    progressByCode,
    revealingAlphaByCode,
    isDark,
    rubHintText,
    renderFrameAndSnapshot,
  ]);

  // Google Map Tiles compliance: dynamic viewport copyright and area zoom limit.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !tileSource.isGoogle || usedFallback) return;

    let control: maplibregl.AttributionControl | null = null;
    let lastText: string | null = null;
    let timer: number | undefined;
    let cancelled = false;
    let zoomRects: MaxZoomRect[] = [];

    const applyZoomLimit = (fallback?: number) => {
      const c = map.getCenter();
      const googleLimit = areaMaxZoom(zoomRects, c.lng, c.lat) ?? fallback;
      if (googleLimit == null) return;
      const limit = Math.min(18, googleZoomToMapZoom(googleLimit));
      if (map.getMaxZoom() !== limit) map.setMaxZoom(limit);
    };

    const onMove = () => applyZoomLimit();

    const setAttribution = (text: string) => {
      if (text === lastText) return;
      lastText = text;
      if (control) map.removeControl(control);
      control = new maplibregl.AttributionControl(googleAttributionOptions(text));
      map.addControl(control, 'top-left');
    };

    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const b = map.getBounds();
        try {
          const res = await api.map.viewport(
            buildViewportUrl(
              {
                zoom: map.getZoom(),
                north: b.getNorth(),
                south: b.getSouth(),
                east: b.getEast(),
                west: b.getWest(),
              },
              tileLang
            )
          );
          if (cancelled) return;
          const rawCopyright =
            typeof res.copyright === 'string' ? res.copyright.trim() : '';
          if (sanitizeAttribution(rawCopyright)) {
            setAttribution(`Google · ${rawCopyright}`);
          }
          zoomRects = res.maxZoomRects ?? [];
          applyZoomLimit(res.maxZoom || undefined);
        } catch {
          // Keep the last known attribution on transient viewport lookup errors.
        }
      }, VIEWPORT_REFRESH_DEBOUNCE_MS);
    };

    setAttribution('Google');
    refresh();
    map.on('moveend', refresh);
    map.on('move', onMove);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      map.off('moveend', refresh);
      map.off('move', onMove);
      if (control && mapRef.current === map) {
        map.removeControl(control);
      }
    };
  }, [mapReady, tileSource.isGoogle, usedFallback, tileLang]);

  useImperativeHandle(
    ref,
    () => ({
      flyToCountry: (code: string) => {
        const map = mapRef.current;
        if (map) {
          pendingFlyCodeRef.current = null;
          executeFlyToCountry(map, code);
        } else {
          pendingFlyCodeRef.current = code;
        }
      },
      zoomIn: () => {
        const map = mapRef.current;
        if (!map) return;
        map.zoomIn({
          duration: reducedMotionRef.current ? 0 : ZOOM_STEP_DURATION_MS,
        });
      },
      zoomOut: () => {
        const map = mapRef.current;
        if (!map) return;
        map.zoomOut({
          duration: reducedMotionRef.current ? 0 : ZOOM_STEP_DURATION_MS,
        });
      },
      hitTestCoin: (
        clientX: number,
        clientY: number,
        coinRadiusPx: number
      ): AtlasHitTestResult | null => {
        const map = mapRef.current;
        const container = containerRef.current;
        if (!map || !container) return null;

        const rect = container.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        const x = clientX - rect.left;
        const y = clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
          return null;
        }

        const lngLat = map.unproject([x, y]);
        if (
          !lngLat ||
          !Number.isFinite(lngLat.lng) ||
          !Number.isFinite(lngLat.lat)
        ) {
          return null;
        }

        if (!isPointOnGlobeSurface(map, x, y, lngLat.lng, lngLat.lat)) {
          return null;
        }

        const center = map.getCenter();
        const width = container.clientWidth || rect.width;
        const height = container.clientHeight || rect.height;
        const zoom = map.getZoom();
        const horizonCos = globeHorizonCos(
          zoom,
          center.lat,
          height || 720,
          getMapTransform(map)?.cameraToCenterDistance
        );
        if (
          !isMapLocationVisible(
            map,
            lngLat.lng,
            lngLat.lat,
            center.lng,
            center.lat,
            horizonCos
          )
        ) {
          return null;
        }

        const radiusDeg = angularRadiusForScreenPx(
          map,
          lngLat.lng,
          lngLat.lat,
          coinRadiusPx
        );

        for (const geom of derivedRef.current.underFoilGeoms) {
          if (isPointInCountry(geom, lngLat.lng, lngLat.lat)) {
            const fittedZoom = estimateFittedZoom(
              geom.mainlandBbox,
              width,
              height
            );
            return {
              lng: lngLat.lng,
              lat: lngLat.lat,
              underFoilCode: geom.code,
              canScratch: zoom >= usableScratchZoom(fittedZoom),
              radiusDeg,
            };
          }
        }

        return {
          lng: lngLat.lng,
          lat: lngLat.lat,
          underFoilCode: null,
          canScratch: false,
          radiusDeg,
        };
      },
    }),
    [executeFlyToCountry]
  );

  const showGoogleBranding = tileSource.isGoogle && !usedFallback;

  return (
    <div className="relative w-full h-full overflow-hidden bg-transparent">
      <div
        ref={containerRef}
        data-testid="atlas-map-container"
        className="absolute inset-0 w-full h-full bg-transparent"
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none z-[2]"
      />
      {showGoogleBranding && (
        <div className="absolute bottom-2 start-[92px] sm:start-[108px] z-[5] flex items-center gap-2 flex-wrap max-w-[calc(100%-13rem)]">
          <img
            src={isDark ? GOOGLE_LOGO_DARK : GOOGLE_LOGO_LIGHT}
            alt="Google Maps"
            width={86}
            height={18}
            draggable={false}
            className="h-[18px] w-auto pointer-events-none select-none shrink-0"
          />
          <div className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-[var(--radius-inner)] bg-[var(--surface)]/88 text-[11px] leading-none text-[var(--ink-secondary)] shadow-xs">
            <a
              href="https://www.google.com/help/terms_maps/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {t('map.googleTerms')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {t('map.googlePrivacy')}
            </a>
          </div>
        </div>
      )}
    </div>
  );
});
