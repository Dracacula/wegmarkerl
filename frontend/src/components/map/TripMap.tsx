import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { useTranslation } from 'react-i18next';
import {
  LocateFixed,
  MapPin,
  MapPinPlus,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Route,
  Search,
  X,
} from 'lucide-react';
import type {
  CategoryDto,
  GeocodingResultDto,
  PublicConfigDto,
  TravelLegDto,
  TripStopDto,
} from '@/lib/types';
import { api } from '@/lib/api';
import { getAppLocale } from '@/i18n';
import { getContrastInk } from '@/lib/categories';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { CloseOnEscape } from '@/lib/CloseOnEscape';
import { useStableCallback } from '@/lib/useStableCallback';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, IconButton, useToast } from '@/components/ui';
import {
  areaMaxZoom,
  buildTileSource,
  googleZoomToMapZoom,
  buildViewportUrl,
  googleAttributionOptions,
  sanitizeAttribution,
  type MaxZoomRect,
} from './mapSource';
import { fitPadding, visibleOffset, type CoveredArea } from './mapRoom';
import { legLine } from './routeGeometry';
import { attachMissingStyleImageFallback, buildPmTilesStyle } from './pmtilesStyle';
import { useMissingTiles } from './useMissingTiles';
import { usePhoneOffline } from '@/lib/connection';
import { MapOfflinePill, OfflineHint } from '@/components/androidApp/OfflineHint';
import { REDUCED_MOTION_QUERY } from '@/lib/useMediaQuery';

const googleLogoForLightMap = '/google-maps-logo-light-outline.svg';
const googleLogoForDarkMap = '/google-maps-logo-dark-outline.svg';

const DEFAULT_MAP_CENTER: [number, number] = [16.3738, 48.2082];
const DEFAULT_MAP_ZOOM = 12;
const USER_LOCATION_MIN_ZOOM = 15;
const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 12000,
  maximumAge: 5000,
};
const VIEWPORT_REFRESH_DEBOUNCE_MS = 400;
const SEARCH_DEBOUNCE_MS = 320;
const CAMERA_ANIMATION_MS = 500;
/** On a phone held sideways one column of buttons would end below the card. */
const LOW_PHONE_ROWS = 'max-md:[@media(max-height:480px)]:grid max-md:[@media(max-height:480px)]:grid-flow-col max-md:[@media(max-height:480px)]:grid-rows-2';
const SINGLE_STOP_ZOOM = 14;
const SEARCH_RESULT_ZOOM = 15;
const FIT_BOUNDS_MAX_ZOOM = 15;
const DARK_RASTER_PAINT = { brightness: 0.72, saturation: -0.35, contrast: 0.1 };
const LIGHT_RASTER_PAINT = { brightness: 1, saturation: 0, contrast: 0 };

export interface MapCameraState {
  center: [number, number];
  zoom: number;
}

export type MapFocusTarget =
  | { kind: 'stop'; stopId: string; nonce: number }
  | { kind: 'leg'; legId: string; nonce: number };

function coordsBounds(coords: [number, number][]): [[number, number], [number, number]] {
  let minLng = coords[0][0];
  let maxLng = coords[0][0];
  let minLat = coords[0][1];
  let maxLat = coords[0][1];
  for (let i = 1; i < coords.length; i++) {
    const [lng, lat] = coords[i];
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

function cameraDurationMs(): number {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  ) {
    return 0;
  }
  return CAMERA_ANIMATION_MS;
}

export interface TripMapProps {
  config?: PublicConfigDto;
  stops: TripStopDto[];
  legs: TravelLegDto[];
  categories: CategoryDto[];
  selectedStopId?: string | null;
  highlightedLegId?: string | null;
  focusTarget?: MapFocusTarget | null;
  readOnly?: boolean;
  showSearch?: boolean;
  activeDayTitle?: string;
  /** Share token of a public shared view; authorizes Google map tiles for anonymous viewers. */
  shareToken?: string;
  /** Fullscreen that the page itself provides by making room. Large screens have their own. */
  fullscreen?: { active: boolean; onToggle: () => void };
  /** What the page lays over the map. The map's own controls and the pins of a day stay clear of it. */
  covered?: CoveredArea;
  cameraRef?: React.MutableRefObject<MapCameraState | null>;
  onSelectStop?: (stopId: string) => void;
  onSelectLeg?: (legId: string) => void;
  onAddStopAtCoords?: (payload: NewStopPlace) => void;
}

interface NewStopPlace {
  title: string;
  latitude: number;
  longitude: number;
  address?: string;
}


interface LineFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

const NO_FEATURES: LineFeature[] = [];

interface StopPin {
  stopId: string;
  element: HTMLButtonElement;
  marker: maplibregl.Marker;
  /** How it is drawn now; null before the first time. */
  selected: boolean | null;
}

function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function TripMap({
  config,
  stops,
  legs,
  categories,
  selectedStopId,
  highlightedLegId,
  focusTarget,
  readOnly = false,
  showSearch = false,
  activeDayTitle,
  shareToken,
  fullscreen,
  covered,
  cameraRef,
  onSelectStop,
  onSelectLeg,
  onAddStopAtCoords,
}: TripMapProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const { resolvedTheme } = useTheme();
  const breakpoint = useBreakpoint();
  const isDesktop = breakpoint === 'desktop';

  // Pages pass new handlers on every redraw. The map keeps its pins and listeners through that.
  const selectStop = useStableCallback((stopId: string) => onSelectStop?.(stopId));
  const selectLeg = useStableCallback((legId: string) => onSelectLeg?.(legId));
  const addStopAtCoords = useStableCallback((payload: NewStopPlace) => onAddStopAtCoords?.(payload));
  const canSelectLeg = Boolean(onSelectLeg);
  const canAddStop = Boolean(onAddStopAtCoords);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<StopPin[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pendingMarkerRef = useRef<maplibregl.Marker | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const restoredCameraRef = useRef(false);
  const lastStopsKeyRef = useRef<string | null>(null);
  const lastHandledFocusNonceRef = useRef<number | null>(null);

  /** What sits on the map (stops, the click handler) is lost with it, so those effects depend on the map in use. */
  const [currentMap, setCurrentMap] = useState<maplibregl.Map | null>(null);
  const [loadedMap, setLoadedMap] = useState<maplibregl.Map | null>(null);
  const mapReady = loadedMap !== null;
  const [dropMode, setDropMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [trackingLocation, setTrackingLocation] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResultDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [foundNothing, setFoundNothing] = useState(false);
  const phoneOffline = usePhoneOffline();
  const searchNeedsInternet = foundNothing && phoneOffline && searchQuery.trim() !== '';
  const { missing: tilesMissing, attempt: mapAttempt, watchTiles } = useMissingTiles();
  const [pendingPlace, setPendingPlace] = useState<GeocodingResultDto | null>(null);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      pendingMarkerRef.current?.remove();
      pendingMarkerRef.current = null;
    };
  }, []);

  const handleToggleLocate = () => {
    if (!('geolocation' in navigator)) {
      pushToast({ title: t('map.locationError'), tone: 'danger' });
      return;
    }
    if (!window.isSecureContext) {
      pushToast({ title: t('map.locationNeedsHttps'), tone: 'danger' });
      return;
    }

    if (trackingLocation) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      setTrackingLocation(false);
      setLocating(false);
      return;
    }

    setLocating(true);
    let centeredOnce = false;

    const placeUserDot = (lng: number, lat: number) => {
      const map = mapRef.current;
      if (!map) return;
      if (!userMarkerRef.current) {
        const el = document.createElement('div');
        el.style.width = '16px';
        el.style.height = '16px';
        el.style.borderRadius = '9999px';
        el.style.backgroundColor = '#2563EB';
        el.style.border = '3px solid #FFFFFF';
        el.style.boxShadow = '0 0 0 6px rgba(37, 99, 235, 0.25)';
        userMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([lng, lat])
          .addTo(map);
      } else {
        userMarkerRef.current.setLngLat([lng, lat]);
      }
      if (!centeredOnce) {
        centeredOnce = true;
        map.flyTo({
          center: [lng, lat],
          zoom: Math.max(map.getZoom(), USER_LOCATION_MIN_ZOOM),
          duration: CAMERA_ANIMATION_MS,
        });
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLocating(false);
        setTrackingLocation(true);
        placeUserDot(pos.coords.longitude, pos.coords.latitude);
      },
      () => {
        setLocating(false);
        setTrackingLocation(false);
        pushToast({ title: t('map.locationError'), tone: 'danger' });
      },
      GEOLOCATION_OPTIONS
    );
  };

  useEffect(() => {
    if (!isDesktop && isFullscreen) {
      setIsFullscreen(false);
    }
  }, [isDesktop, isFullscreen]);

  // MapLibre does not notice container size changes on its own, so resize after the layout settles.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      mapRef.current?.resize();
    });
    return () => window.cancelAnimationFrame(id);
  }, [isFullscreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      mapRef.current?.resize();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const appLocale = getAppLocale();
  const isSubmitOnlyGeocoder = config?.geocodingProvider === 'nominatim';
  const searchReqIdRef = useRef(0);
  const {
    isGoogle,
    isVector,
    isPmTiles = false,
    tileUrl,
    attribution,
    maxZoom: tileMaxZoom,
  } = buildTileSource(config, appLocale, shareToken, window.location.origin, resolvedTheme);
  const pmTilesTheme = isPmTiles ? resolvedTheme : 'light';
  const hasLocalTileFonts = config?.hasLocalTileFonts ?? false;

  const categoriesById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const stopsById = useMemo(
    () => new Map(stops.map((s) => [s.id, s])),
    [stops]
  );

  const routeFeatures = useMemo(() => {
    const walkFeatures: LineFeature[] = [];
    const primaryFeatures: LineFeature[] = [];
    const pendingFeatures: LineFeature[] = [];
    const byLegId = new Map<string, LineFeature>();

    for (const leg of legs) {
      const coords = legLine(leg, stopsById, isGoogle);
      if (!coords || coords.length < 2) continue;
      const feature: LineFeature = {
        type: 'Feature',
        properties: { id: leg.id, mode: leg.mode },
        geometry: { type: 'LineString', coordinates: coords },
      };
      byLegId.set(leg.id, feature);
      if (leg.routingStatus === 'Pending') {
        pendingFeatures.push(feature);
      } else if (leg.mode === 'Walk') {
        walkFeatures.push(feature);
      } else {
        primaryFeatures.push(feature);
      }
    }
    return { walkFeatures, primaryFeatures, pendingFeatures, byLegId };
  }, [legs, stopsById, isGoogle]);

  const legFeatures = useMemo(() => {
    const { byLegId, ...features } = routeFeatures;
    const highlighted = highlightedLegId ? byLegId.get(highlightedLegId) : undefined;
    return { ...features, highlightFeatures: highlighted ? [highlighted] : NO_FEATURES };
  }, [routeFeatures, highlightedLegId]);

  const legFeaturesRef = useRef(legFeatures);
  legFeaturesRef.current = legFeatures;
  const drawnFeaturesRef = useRef(new WeakMap<maplibregl.Source, LineFeature[]>());

  const resolvedThemeRef = useRef(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;

  const applyThemeAndRouteLayers = useCallback((map: maplibregl.Map) => {
    const isDark = resolvedThemeRef.current === 'dark';
    const routeColor = readCssVar('--route-primary', '#1B5E4B');
    const walkColor = readCssVar('--walk-accent', '#C97A16');
    const pendingColor = readCssVar('--ink-muted', '#5B6D7A');
    const inkColor = readCssVar('--ink-primary', '#15222B');

    if (map.getLayer('osm-tiles')) {
      const rasterPaint = isDark ? DARK_RASTER_PAINT : LIGHT_RASTER_PAINT;
      const targetBrightness = rasterPaint.brightness;
      const targetSat = rasterPaint.saturation;
      const targetContrast = rasterPaint.contrast;
      if (map.getPaintProperty('osm-tiles', 'raster-brightness-max') !== targetBrightness) {
        map.setPaintProperty('osm-tiles', 'raster-brightness-max', targetBrightness);
      }
      if (map.getPaintProperty('osm-tiles', 'raster-saturation') !== targetSat) {
        map.setPaintProperty('osm-tiles', 'raster-saturation', targetSat);
      }
      if (map.getPaintProperty('osm-tiles', 'raster-contrast') !== targetContrast) {
        map.setPaintProperty('osm-tiles', 'raster-contrast', targetContrast);
      }
    }

    const { walkFeatures, primaryFeatures, pendingFeatures, highlightFeatures } = legFeaturesRef.current;

    const upsertSource = (id: string, features: LineFeature[]) => {
      const data = { type: 'FeatureCollection' as const, features };
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing && drawnFeaturesRef.current.get(existing) === features) return;
      if (existing) {
        existing.setData(data);
      } else {
        map.addSource(id, { type: 'geojson', data });
      }
      const source = map.getSource(id);
      if (source) drawnFeaturesRef.current.set(source, features);
    };

    upsertSource('wegmarkerl-walk-legs', walkFeatures);
    upsertSource('wegmarkerl-primary-legs', primaryFeatures);
    upsertSource('wegmarkerl-pending-legs', pendingFeatures);
    upsertSource('wegmarkerl-highlight-leg', highlightFeatures);

    if (!map.getLayer('wegmarkerl-primary-legs-layer')) {
      map.addLayer({
        id: 'wegmarkerl-primary-legs-layer',
        type: 'line',
        source: 'wegmarkerl-primary-legs',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': routeColor,
          'line-width': 3.5,
          'line-opacity': 0.9,
        },
      });
    } else if (map.getPaintProperty('wegmarkerl-primary-legs-layer', 'line-color') !== routeColor) {
      map.setPaintProperty('wegmarkerl-primary-legs-layer', 'line-color', routeColor);
    }

    if (!map.getLayer('wegmarkerl-walk-legs-layer')) {
      map.addLayer({
        id: 'wegmarkerl-walk-legs-layer',
        type: 'line',
        source: 'wegmarkerl-walk-legs',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': walkColor,
          'line-width': 3.5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.92,
        },
      });
    } else if (map.getPaintProperty('wegmarkerl-walk-legs-layer', 'line-color') !== walkColor) {
      map.setPaintProperty('wegmarkerl-walk-legs-layer', 'line-color', walkColor);
    }

    if (!map.getLayer('wegmarkerl-pending-legs-layer')) {
      map.addLayer({
        id: 'wegmarkerl-pending-legs-layer',
        type: 'line',
        source: 'wegmarkerl-pending-legs',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': pendingColor,
          'line-width': 3,
          'line-dasharray': [1.5, 2.5],
          'line-opacity': 0.7,
        },
      });
    } else if (map.getPaintProperty('wegmarkerl-pending-legs-layer', 'line-color') !== pendingColor) {
      map.setPaintProperty('wegmarkerl-pending-legs-layer', 'line-color', pendingColor);
    }

    if (!map.getLayer('wegmarkerl-highlight-leg-layer')) {
      map.addLayer({
        id: 'wegmarkerl-highlight-leg-layer',
        type: 'line',
        source: 'wegmarkerl-highlight-leg',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': inkColor,
          'line-width': 6,
          'line-opacity': 0.35,
        },
      });
    } else if (map.getPaintProperty('wegmarkerl-highlight-leg-layer', 'line-color') !== inkColor) {
      map.setPaintProperty('wegmarkerl-highlight-leg-layer', 'line-color', inkColor);
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const saved = cameraRef?.current;
    restoredCameraRef.current = Boolean(saved);

    const styleSpec: string | maplibregl.StyleSpecification = isPmTiles
      ? buildPmTilesStyle(
          { tileUrl, attribution },
          {
            theme: pmTilesTheme,
            lang: appLocale,
            origin: window.location.origin,
            shareToken,
            hasLocalFonts: hasLocalTileFonts,
          }
        )
      : isVector
        ? tileUrl
        : {
            version: 8,
            sources: {
              osm: {
                type: 'raster',
                tiles: [tileUrl],
                tileSize: 256,
                // Deepest zoom the server has tiles for; MapLibre enlarges them beyond it, so the
                // map never goes blank when zooming in further.
                maxzoom: tileMaxZoom,
                // Google attribution is supplied by the dynamic control below
                ...(isGoogle ? {} : { attribution }),
              },
            },
            layers: [
              {
                id: 'osm-tiles',
                type: 'raster',
                source: 'osm',
                minzoom: 0,
              },
            ],
          };

    const map = new maplibregl.Map({
      container,
      style: styleSpec,
      ...(isGoogle
        ? { attributionControl: false as const }
        : isVector
          ? { attributionControl: { compact: true, customAttribution: attribution } }
          : {}),
      center: saved ? saved.center : DEFAULT_MAP_CENTER,
      zoom: saved ? saved.zoom : DEFAULT_MAP_ZOOM,
    });

    const saveCamera = () => {
      if (!cameraRef) return;
      const c = map.getCenter();
      cameraRef.current = { center: [c.lng, c.lat], zoom: map.getZoom() };
    };

    let syncingStyle = false;
    const handleStyleData = () => {
      if (syncingStyle || !map.isStyleLoaded()) return;
      syncingStyle = true;
      try {
        applyThemeAndRouteLayers(map);
      } finally {
        syncingStyle = false;
      }
    };

    const detachMissingImage = attachMissingStyleImageFallback(map);
    const stopWatchingTiles = watchTiles(map);

    map.on('load', () => {
      setLoadedMap(map);
      handleStyleData();
    });
    map.on('styledata', handleStyleData);
    map.on('moveend', saveCamera);

    mapRef.current = map;
    setCurrentMap(map);
    return () => {
      saveCamera();
      setLoadedMap(null);
      pinsRef.current.forEach(({ marker }) => marker.remove());
      pinsRef.current = [];
      pendingMarkerRef.current?.remove();
      pendingMarkerRef.current = null;
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      detachMissingImage();
      stopWatchingTiles();
      map.off('styledata', handleStyleData);
      map.off('moveend', saveCamera);
      map.remove();
      mapRef.current = null;
    };
  }, [tileUrl, attribution, tileMaxZoom, isGoogle, isVector, isPmTiles, pmTilesTheme, appLocale, shareToken, hasLocalTileFonts, cameraRef, applyThemeAndRouteLayers, watchTiles, mapAttempt]);

  // Google Map Tiles terms: show Google's copyright for the visible area.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isGoogle) return;

    let control: maplibregl.AttributionControl | null = null;
    let lastText: string | null = null;
    let timer: number | undefined;
    let cancelled = false;
    let zoomRects: MaxZoomRect[] = [];

    // Stop zooming where Google has no sharper imagery (no blurry enlarged tiles). Runs on every
    // movement frame, so zooming in stops at the limit instead of overshooting and snapping back.
    const applyZoomLimit = (fallback?: number) => {
      const c = map.getCenter();
      const googleLimit = areaMaxZoom(zoomRects, c.lng, c.lat) ?? fallback;
      if (googleLimit == null) return;
      const limit = googleZoomToMapZoom(googleLimit);
      if (map.getMaxZoom() !== limit) map.setMaxZoom(limit);
    };
    const onMove = () => applyZoomLimit();

    const setAttribution = (text: string) => {
      if (text === lastText) return;
      lastText = text;
      if (control) map.removeControl(control);
      control = new maplibregl.AttributionControl(googleAttributionOptions(text));
      map.addControl(control, 'bottom-right');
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
              appLocale,
              shareToken
            )
          );
          if (cancelled) return;
          const safeCopyright = sanitizeAttribution(res.copyright);
          if (safeCopyright) setAttribution(`Google · ${safeCopyright}`);
          zoomRects = res.maxZoomRects ?? [];
          applyZoomLimit(res.maxZoom || undefined);
        } catch {
          // keep the last known attribution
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
      if (control && mapRef.current === map) map.removeControl(control);
    };
  }, [mapReady, isGoogle, appLocale, shareToken]);

  useEffect(() => {
    // A theme change builds a new map, which must not be drawn on before it has loaded.
    if (!loadedMap || loadedMap !== mapRef.current) return;
    applyThemeAndRouteLayers(loadedMap);
  }, [legFeatures, resolvedTheme, loadedMap, applyThemeAndRouteLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || readOnly || !canAddStop) return;

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      if (!dropMode) return;
      const { lng, lat } = e.lngLat;
      const latNum = Number(lat.toFixed(6));
      const lngNum = Number(lng.toFixed(6));
      setDropMode(false);

      // Reverse lookup is best effort: fall back to the formatted coordinates as the title.
      void (async () => {
        try {
          const matches = await api.geocoding.search(
            `${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`,
            getAppLocale()
          );
          const first = matches[0];
          addStopAtCoords({
            title: first?.name || first?.displayName?.split(',')[0] || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            latitude: latNum,
            longitude: lngNum,
            address: first?.address || first?.displayName,
          });
        } catch {
          addStopAtCoords({
            title: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            latitude: latNum,
            longitude: lngNum,
          });
        }
      })();
    };

    map.getCanvas().style.cursor = dropMode ? 'crosshair' : '';
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
      if (map.getCanvas()) map.getCanvas().style.cursor = '';
    };
  }, [currentMap, dropMode, readOnly, canAddStop, addStopAtCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    pinsRef.current.forEach(({ marker }) => marker.remove());
    pinsRef.current = [];
    const fallbackColor = readCssVar('--route-primary', '#1B5E4B');

    stops.forEach((stop, index) => {
      if (stop.latitude == null || stop.longitude == null) return;
      const cat = stop.categoryId ? categoriesById.get(stop.categoryId) : undefined;
      const bg = cat?.colorHex || fallbackColor;

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `${index + 1}. ${stop.title}`);
      el.style.borderRadius = '9999px';
      el.style.backgroundColor = bg;
      el.style.color = getContrastInk(
        bg,
        resolvedTheme === 'dark' ? '#0E1419' : '#FFFFFF'
      );
      el.style.fontFamily = 'var(--font-numeric)';
      el.style.fontWeight = '600';
      el.style.fontSize = '13px';
      el.style.fontVariantNumeric = 'tabular-nums';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.cursor = 'pointer';
      el.textContent = String(index + 1);
      el.title = stop.title;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectStop(stop.id);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stop.longitude, stop.latitude])
        .addTo(map);
      pinsRef.current.push({ stopId: stop.id, element: el, marker, selected: null });
    });
  }, [currentMap, stops, categoriesById, selectStop, resolvedTheme]);

  // Runs after the pins above are made anew, and alone when only the selection changes.
  useEffect(() => {
    const ringColor = readCssVar('--surface', '#FFFFFF');
    const inkColor = readCssVar('--ink-primary', '#15222B');
    for (const pin of pinsRef.current) {
      const selected = pin.stopId === selectedStopId;
      if (pin.selected === selected) continue;
      pin.selected = selected;
      const size = selected ? '32px' : '28px';
      pin.element.style.width = size;
      pin.element.style.height = size;
      pin.element.style.border = `${selected ? 3 : 2}px solid ${ringColor}`;
      pin.element.style.boxShadow = selected
        ? `0 0 0 2px ${inkColor}, 0 4px 10px rgba(0,0,0,0.3)`
        : '0 2px 6px rgba(0,0,0,0.28)';
    }
  }, [currentMap, stops, categoriesById, selectedStopId, resolvedTheme]);

  useEffect(() => {
    const map = mapRef.current;
    pendingMarkerRef.current?.remove();
    pendingMarkerRef.current = null;
    if (!map || !pendingPlace) return;

    const el = document.createElement('div');
    el.style.width = '18px';
    el.style.height = '18px';
    el.style.borderRadius = '9999px';
    el.style.backgroundColor = readCssVar('--walk-accent', '#C97A16');
    el.style.border = '3px solid #FFFFFF';
    el.style.boxShadow = '0 2px 8px rgba(0,0,0,0.35)';

    pendingMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([pendingPlace.longitude, pendingPlace.latitude])
      .addTo(map);
  }, [currentMap, pendingPlace, resolvedTheme]);

  // Read when the camera moves: a card that is dragged must not move the map.
  const openMiddle = useStableCallback(() => visibleOffset(covered));
  const openPadding = useStableCallback(() =>
    fitPadding({ width: containerRef.current?.clientWidth ?? 0, height: containerRef.current?.clientHeight ?? 0 }, covered, showSearch)
  );

  const fitDayBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords = stops
      .filter((s) => s.latitude != null && s.longitude != null)
      .map((s) => [s.longitude as number, s.latitude as number] as [number, number]);
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.flyTo({ center: coords[0], zoom: SINGLE_STOP_ZOOM, offset: openMiddle(), duration: CAMERA_ANIMATION_MS });
      return;
    }
    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(coords[0], coords[0])
    );
    map.fitBounds(bounds, {
      padding: openPadding(),
      maxZoom: FIT_BOUNDS_MAX_ZOOM,
      duration: CAMERA_ANIMATION_MS,
    });
  }, [stops, openMiddle, openPadding]);

  const stopsKey = stops.map((s) => `${s.id}:${s.latitude}:${s.longitude}`).join('|');

  useEffect(() => {
    if (!mapReady) return;
    const keepsRestoredCamera = restoredCameraRef.current && lastStopsKeyRef.current === null;
    if (keepsRestoredCamera) {
      lastStopsKeyRef.current = stopsKey;
      restoredCameraRef.current = false;
      return;
    }
    if (lastStopsKeyRef.current === stopsKey) return;
    lastStopsKeyRef.current = stopsKey;
    fitDayBounds();
  }, [mapReady, stopsKey, fitDayBounds]);

  // Fly/fit camera when the user clicks a stop card, route pill, or map pin/line.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget) return;
    if (lastHandledFocusNonceRef.current === focusTarget.nonce) return;
    lastHandledFocusNonceRef.current = focusTarget.nonce;

    const duration = cameraDurationMs();
    if (focusTarget.kind === 'stop') {
      const stop = stopsById.get(focusTarget.stopId);
      if (stop?.latitude == null || stop?.longitude == null) return;
      map.flyTo({
        center: [stop.longitude, stop.latitude],
        zoom: Math.max(map.getZoom(), SINGLE_STOP_ZOOM),
        offset: openMiddle(),
        duration,
      });
      return;
    }

    const leg = legs.find((l) => l.id === focusTarget.legId);
    const coords = leg ? legLine(leg, stopsById, isGoogle) : null;
    if (!coords || coords.length === 0) return;
    const [[minLng, minLat], [maxLng, maxLat]] = coordsBounds(coords);
    if (Math.abs(maxLng - minLng) < 1e-6 && Math.abs(maxLat - minLat) < 1e-6) {
      map.flyTo({
        center: [minLng, minLat],
        zoom: Math.max(map.getZoom(), SINGLE_STOP_ZOOM),
        offset: openMiddle(),
        duration,
      });
      return;
    }
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: openPadding(),
        maxZoom: FIT_BOUNDS_MAX_ZOOM,
        duration,
      }
    );
  }, [mapReady, focusTarget, stopsById, legs, isGoogle, openMiddle, openPadding]);

  // Allow clicking route lines directly on the map to highlight and focus them.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !canSelectLeg || dropMode) return;
    const layerIds = [
      'wegmarkerl-primary-legs-layer',
      'wegmarkerl-walk-legs-layer',
      'wegmarkerl-pending-legs-layer',
    ];
    const handleLineClick = (e: maplibregl.MapLayerMouseEvent) => {
      const legId = e.features?.[0]?.properties?.id;
      if (typeof legId === 'string' && legId) {
        selectLeg(legId);
      }
    };
    const handleLineEnter = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const handleLineLeave = () => {
      map.getCanvas().style.cursor = '';
    };
    for (const id of layerIds) {
      map.on('click', id, handleLineClick);
      map.on('mouseenter', id, handleLineEnter);
      map.on('mouseleave', id, handleLineLeave);
    }
    return () => {
      for (const id of layerIds) {
        map.off('click', id, handleLineClick);
        map.off('mouseenter', id, handleLineEnter);
        map.off('mouseleave', id, handleLineLeave);
      }
    };
  }, [mapReady, canSelectLeg, selectLeg, dropMode]);

  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const executeSearch = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    setFoundNothing(false);
    if (q.length < 2) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearching(false);
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const reqId = ++searchReqIdRef.current;
    setSearching(true);
    try {
      const res = await api.geocoding.search(q, getAppLocale(), controller.signal);
      if (reqId === searchReqIdRef.current && !controller.signal.aborted) {
        setSearchResults(res.slice(0, 6));
        setFoundNothing(res.length === 0);
      }
    } catch {
      if (reqId === searchReqIdRef.current && !controller.signal.aborted) {
        setSearchResults([]);
        setFoundNothing(true);
      }
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSearching(false);
      }
    }
  }, []);

  // Nominatim is submit-only per the OSM usage policy, so no debounced search for it.
  useEffect(() => {
    if (!showSearch) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 2) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearching(false);
      return;
    }
    if (isSubmitOnlyGeocoder) {
      return;
    }
    const timer = window.setTimeout(() => {
      void executeSearch(q);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [searchQuery, showSearch, isSubmitOnlyGeocoder, executeSearch]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(searchQuery);
  };

  const handleSelectSearchResult = (item: GeocodingResultDto) => {
    mapRef.current?.flyTo({
      center: [item.longitude, item.latitude],
      zoom: SEARCH_RESULT_ZOOM,
      offset: openMiddle(),
      duration: CAMERA_ANIMATION_MS,
    });
    setPendingPlace(item);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleConfirmPendingPlace = () => {
    if (!pendingPlace || !onAddStopAtCoords) return;
    onAddStopAtCoords({
      title: pendingPlace.name || pendingPlace.displayName.split(',')[0],
      latitude: pendingPlace.latitude,
      longitude: pendingPlace.longitude,
      address: pendingPlace.address || pendingPlace.displayName,
    });
    setPendingPlace(null);
  };

  const fullscreenSwitch = isDesktop ? { active: isFullscreen, onToggle: () => setIsFullscreen((v) => !v) } : fullscreen;
  const belowBars = 'translate-y-[var(--map-top,0px)] transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none';

  const ctrlBtnClass =
    'h-11 w-11 sm:h-9 sm:w-9 coarse:h-11 coarse:w-11 inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] atlas-interactive cursor-pointer transition-colors';

  return (
    <div
      style={covered && ({ '--map-top': `${covered.top}px`, '--sheet-h': `${covered.bottom}px` } as React.CSSProperties)}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-full h-[100dvh] bg-[var(--surface-inset)] overflow-hidden [&_.maplibregl-ctrl-bottom-right]:!bottom-[var(--sheet-h,0px)] [&_.maplibregl-ctrl-bottom-left]:!bottom-[var(--sheet-h,0px)]'
          : 'relative w-full h-full min-w-0 min-h-0 bg-[var(--surface-inset)] overflow-hidden [&_.maplibregl-ctrl-bottom-right]:!bottom-[var(--sheet-h,0px)] [&_.maplibregl-ctrl-bottom-left]:!bottom-[var(--sheet-h,0px)]'
      }
    >
      <div ref={containerRef} className="w-full h-full" />
      {isFullscreen && <CloseOnEscape onClose={() => setIsFullscreen(false)} />}

      {tilesMissing && !dropMode && <MapOfflinePill belowSearch={showSearch}>{t('androidApp.offline.map')}</MapOfflinePill>}

      {showSearch && (
        <div className={`absolute top-3 start-3 z-10 w-[calc(100%-5rem)] max-w-xs ${belowBars}`}>
          <form
            onSubmit={handleSearchSubmit}
            className="atlas-popover flex items-center gap-1.5 px-2.5 h-11 sm:h-9 coarse:h-11"
          >
            <Search className="h-4 w-4 text-[var(--ink-muted)] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isSubmitOnlyGeocoder
                  ? t('map.searchSubmitPlaceholder')
                  : t('map.searchPlaceholder')
              }
              aria-label={t('map.searchPlaceholder')}
              className="w-full min-w-0 bg-transparent text-base sm:text-[13px] coarse:text-base text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                }}
                className="h-8 w-8 coarse:h-10 coarse:w-10 rounded-[var(--radius-control)] inline-flex items-center justify-center text-[var(--ink-muted)] atlas-interactive cursor-pointer shrink-0"
                aria-label={t('app.close')}
              >
                <X className="h-4 w-4" />
              </button>
            )}
            {isSubmitOnlyGeocoder && (
              <button
                type="submit"
                disabled={searchQuery.trim().length < 2 || searching}
                aria-label={t('app.search')}
                title={t('app.search')}
                className="h-8 coarse:h-9 px-2 -me-1 rounded-[var(--radius-control)] bg-[var(--route-primary)] text-[var(--ink-inverse)] text-xs font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                {t('app.search')}
              </button>
            )}
          </form>
          {(searchResults.length > 0 || searching || searchNeedsInternet) && (
            <div className="mt-1.5 atlas-popover p-1 max-h-60 overflow-y-auto atlas-scroll">
              {searchNeedsInternet ? (
                <OfflineHint title={t('androidApp.offline.search')} text={t('androidApp.offline.searchHint')} />
              ) : searching ? (
                <div className="px-2.5 py-2 text-xs text-[var(--ink-muted)]">
                  {t('timeline.searching')}
                </div>
              ) : (
                searchResults.map((item, idx) => (
                  <button
                    key={`${item.latitude}-${item.longitude}-${idx}`}
                    type="button"
                    onClick={() => handleSelectSearchResult(item)}
                    className="w-full text-start px-2.5 py-2 min-h-11 sm:min-h-9 coarse:min-h-11 rounded-[var(--radius-control)] atlas-interactive cursor-pointer"
                  >
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {item.name || item.displayName.split(',')[0]}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate">
                      {item.address || item.displayName}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {dropMode && (
        <div
          className={`absolute start-3 z-10 max-w-[calc(100%-5rem)] atlas-popover px-3 py-2 flex items-center gap-2 text-xs font-medium text-[var(--route-ink)] ${belowBars} ${
            showSearch ? 'top-16' : 'top-3'
          }`}
        >
          <MapPinPlus className="h-4 w-4 shrink-0 text-[var(--route-primary)]" />
          <span className="truncate">{t('map.dropPinActive')}</span>
          <button
            type="button"
            onClick={() => setDropMode(false)}
            aria-label={t('app.cancel')}
            className="relative ms-1 -me-1.5 h-8 w-8 coarse:h-11 coarse:w-11 inline-flex items-center justify-center rounded-[var(--radius-control)] atlas-interactive cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className={`absolute top-3 end-3 z-10 bg-[var(--surface)] border border-[var(--border-subtle)] rounded-[var(--radius-control)] shadow-[var(--elevation-card)] flex flex-col divide-y divide-[var(--border-subtle)] overflow-hidden ${LOW_PHONE_ROWS} ${belowBars}`}>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label={t('map.zoomIn')}
          title={t('map.zoomIn')}
          className={ctrlBtnClass}
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label={t('map.zoomOut')}
          title={t('map.zoomOut')}
          className={ctrlBtnClass}
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={fitDayBounds}
          aria-label={t('map.fitRoute')}
          title={t('map.fitRoute')}
          className={ctrlBtnClass}
        >
          <Route className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleToggleLocate}
          aria-pressed={trackingLocation}
          aria-label={t('map.locateMe')}
          title={locating ? t('map.locating') : t('map.locateMe')}
          className={`${ctrlBtnClass} ${
            trackingLocation
              ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
              : ''
          }`}
        >
          <LocateFixed className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`} />
        </button>
        {!readOnly && onAddStopAtCoords && (
          <button
            type="button"
            onClick={() => setDropMode((v) => !v)}
            aria-pressed={dropMode}
            aria-label={dropMode ? t('map.dropPinActive') : t('map.addAtLocation')}
            title={dropMode ? t('map.dropPinActive') : t('map.dropPinHint')}
            className={`${ctrlBtnClass} ${
              dropMode
                ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)] hover:text-[var(--ink-inverse)]'
                : ''
            }`}
          >
            <MapPinPlus className="h-4 w-4" />
          </button>
        )}
        {fullscreenSwitch && (
          <button
            type="button"
            onClick={fullscreenSwitch.onToggle}
            aria-pressed={fullscreenSwitch.active}
            aria-label={fullscreenSwitch.active ? t('map.exitFullscreen') : t('map.fullscreen')}
            title={fullscreenSwitch.active ? t('map.exitFullscreen') : t('map.fullscreen')}
            className={`${ctrlBtnClass} ${
              fullscreenSwitch.active
                ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                : ''
            }`}
          >
            {fullscreenSwitch.active ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Google Maps Platform §3.2.2 requires the logo and the terms links. */}
      {isGoogle && (
        <div
          style={{ bottom: 'calc(5px + var(--sheet-h, 0px))' }}
          className="absolute start-[10px] z-[5] flex items-center gap-2 flex-wrap max-w-[calc(100%-10rem)]"
        >
          <img
            src={resolvedTheme === 'dark' ? googleLogoForDarkMap : googleLogoForLightMap}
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

      {pendingPlace && (
        <div
          style={{
            // Leave the Google logo uncovered (18px logo + 10px clear space above + 5px below).
            bottom: isGoogle
              ? 'calc(12px + 33px + var(--sheet-h, 0px))'
              : 'calc(12px + var(--sheet-h, 0px))',
          }}
          className="absolute start-3 end-3 sm:end-auto sm:w-80 z-10 atlas-popover p-3 flex flex-col gap-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <MapPin className="h-4 w-4 text-[var(--walk-ink)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                  {pendingPlace.name || pendingPlace.displayName.split(',')[0]}
                </div>
                <div className="text-xs text-[var(--ink-muted)] line-clamp-2">
                  {pendingPlace.address || pendingPlace.displayName}
                </div>
              </div>
            </div>
            <IconButton
              variant="ghost"
              aria-label={t('app.close')}
              onClick={() => setPendingPlace(null)}
              className="-mt-1 -me-1 shrink-0"
            >
              <X className="h-4 w-4" />
            </IconButton>
          </div>
          {!readOnly && onAddStopAtCoords && (
            <div className="flex justify-end">
              <Button size="sm" variant="primary" onClick={handleConfirmPendingPlace}>
                <Plus className="h-3.5 w-3.5" />
                {t('map.addToDay', { day: activeDayTitle || t('days.day') })}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
