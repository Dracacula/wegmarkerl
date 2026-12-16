import type maplibregl from 'maplibre-gl';
import type { AtlasCountryState } from '@/lib/types';
import type { TileSource } from '@/components/map/mapSource';
import { buildPmTilesStyle } from '@/components/map/pmtilesStyle';
import type { CountriesDataset, CountryGeometry, LngLat } from './countriesData';

export const ATLAS_COUNTRIES_SOURCE_ID = 'atlas-countries';
export const ATLAS_BASE_COUNTRIES_SOURCE_ID = 'atlas-base-countries';
export const ATLAS_RASTER_SOURCE_ID = 'atlas-raster';
export const ATLAS_RASTER_LAYER_ID = 'atlas-raster-tiles';
export const ATLAS_EARNED_FILL_LAYER_ID = 'atlas-earned-fill';
export const ATLAS_EARNED_LINE_LAYER_ID = 'atlas-earned-line';
export const ATLAS_PLANNED_LINE_LAYER_ID = 'atlas-planned-line';

const ATLAS_OCEAN_LAYER_ID = 'atlas-ocean';
const ATLAS_BASE_LAND_LAYER_ID = 'atlas-base-land';
const ATLAS_BASE_BORDERS_LAYER_ID = 'atlas-base-borders';

const DARK_RASTER_PAINT = {
  'raster-brightness-max': 0.72,
  'raster-saturation': -0.35,
  'raster-contrast': 0.1,
} as const;

const LIGHT_RASTER_PAINT = {
  'raster-brightness-max': 1,
  'raster-saturation': 0,
  'raster-contrast': 0,
} as const;

const PLAIN_COLORS = {
  light: {
    ocean: '#DCE7EE',
    land: '#F4F1EA',
    border: '#8FA2B0',
  },
  dark: {
    ocean: '#0F1A22',
    land: '#1A2730',
    border: '#314554',
  },
} as const;

const OVERLAY_COLORS = {
  light: {
    earned: '#1B5E4B',
    planned: '#3C505C',
  },
  dark: {
    earned: '#3DAE8B',
    planned: '#AFC0CA',
  },
} as const;

export type AtlasFeatureState = AtlasCountryState | 'None';

export interface AtlasCountryFeatureProperties {
  code: string;
  state: AtlasFeatureState;
}

export type AtlasCountryGeometry =
  | { type: 'Polygon'; coordinates: LngLat[][] }
  | { type: 'MultiPolygon'; coordinates: LngLat[][][] };

export interface AtlasCountryFeature {
  type: 'Feature';
  properties: AtlasCountryFeatureProperties;
  geometry: AtlasCountryGeometry;
}

export interface AtlasCountriesFeatureCollection {
  type: 'FeatureCollection';
  features: AtlasCountryFeature[];
}

const EMPTY_STATE_MAP: ReadonlyMap<string, AtlasCountryState> = new Map();

function closeRing(ring: readonly LngLat[]): LngLat[] {
  if (ring.length === 0) return [];
  const closed: LngLat[] = ring.map(([lng, lat]) => [lng, lat]);
  const first = closed[0];
  const last = closed[closed.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    closed.push([first[0], first[1]]);
  }
  return closed;
}

function countryToGeometry(country: CountryGeometry): AtlasCountryGeometry | null {
  const polygons: LngLat[][][] = [];

  for (const poly of country.polygons) {
    const rings: LngLat[][] = [];
    for (const ring of poly.rings) {
      if (ring.length < 3) continue;
      rings.push(closeRing(ring));
    }
    if (rings.length > 0) {
      polygons.push(rings);
    }
  }

  if (polygons.length === 0) return null;
  if (polygons.length === 1) {
    return {
      type: 'Polygon',
      coordinates: polygons[0],
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: polygons,
  };
}

export interface BuildCountriesFeatureCollectionOptions {
  /** When true, emit only 'Scratched' and 'Planned' features (used for ATLAS_COUNTRIES_SOURCE_ID). */
  onlyOverlayStates?: boolean;
}

/**
 * Builds a GeoJSON FeatureCollection of countries in the dataset, tagging
 * each feature with its ISO code and current Atlas state ('Scratched' | 'UnderFoil' | 'Planned' | 'None').
 */
export function buildCountriesFeatureCollection(
  dataset: CountriesDataset,
  stateByCode: ReadonlyMap<string, AtlasCountryState>,
  options?: BuildCountriesFeatureCollectionOptions
): AtlasCountriesFeatureCollection {
  const onlyOverlay = options?.onlyOverlayStates ?? false;
  const features: AtlasCountryFeature[] = [];

  for (const country of dataset.countries) {
    const state: AtlasFeatureState = stateByCode.get(country.code) ?? 'None';
    if (onlyOverlay && state !== 'Scratched' && state !== 'Planned') {
      continue;
    }
    const geometry = countryToGeometry(country);
    if (!geometry) continue;
    features.push({
      type: 'Feature',
      properties: {
        code: country.code,
        state,
      },
      geometry,
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Offline cartographic globe style built purely from the bundled countries dataset.
 * Requires zero external network requests.
 */
export function buildPlainOutlineStyle(
  dataset: CountriesDataset,
  isDark: boolean
): maplibregl.StyleSpecification {
  const palette = isDark ? PLAIN_COLORS.dark : PLAIN_COLORS.light;

  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      [ATLAS_BASE_COUNTRIES_SOURCE_ID]: {
        type: 'geojson',
        data: buildCountriesFeatureCollection(dataset, EMPTY_STATE_MAP),
      },
    },
    layers: [
      {
        id: ATLAS_OCEAN_LAYER_ID,
        type: 'background',
        paint: {
          'background-color': palette.ocean,
        },
      },
      {
        id: ATLAS_BASE_LAND_LAYER_ID,
        type: 'fill',
        source: ATLAS_BASE_COUNTRIES_SOURCE_ID,
        paint: {
          'fill-color': palette.land,
        },
      },
      {
        id: ATLAS_BASE_BORDERS_LAYER_ID,
        type: 'line',
        source: ATLAS_BASE_COUNTRIES_SOURCE_ID,
        paint: {
          'line-color': palette.border,
          'line-width': 0.75,
          'line-opacity': 0.75,
        },
      },
    ],
  };
}

/**
 * Builds the primary Atlas MapLibre style from the configured TileSource.
 * Vector styles return their style URL string (globe projection is applied on style.load);
 * raster and Google proxy styles return an inline raster StyleSpecification with globe projection.
 */
export function buildPrimaryAtlasStyle(
  tileSource: TileSource,
  isDark: boolean,
  options?: { lang?: 'de' | 'en'; origin?: string; hasLocalFonts?: boolean }
): string | maplibregl.StyleSpecification {
  if (tileSource.isPmTiles) {
    return buildPmTilesStyle(tileSource, {
      theme: isDark ? 'dark' : 'light',
      lang: options?.lang ?? 'en',
      origin: options?.origin ?? (typeof window !== 'undefined' ? window.location.origin : ''),
      hasLocalFonts: options?.hasLocalFonts,
      globe: true,
    });
  }

  if (tileSource.isVector) {
    return tileSource.tileUrl;
  }

  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      [ATLAS_RASTER_SOURCE_ID]: {
        type: 'raster',
        tiles: [tileSource.tileUrl],
        tileSize: 256,
        maxzoom: tileSource.maxZoom,
        // Google attribution is supplied dynamically via googleAttributionOptions.
        ...(tileSource.isGoogle ? {} : { attribution: tileSource.attribution }),
      },
    },
    layers: [
      {
        id: ATLAS_RASTER_LAYER_ID,
        type: 'raster',
        source: ATLAS_RASTER_SOURCE_ID,
        minzoom: 0,
        paint: isDark ? { ...DARK_RASTER_PAINT } : { ...LIGHT_RASTER_PAINT },
      },
    ],
  };
}

/**
 * Returns the first symbol layer ID in the active style so country fills and
 * borders are inserted beneath place/country labels.
 */
export function findFirstLabelLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle?.()?.layers;
  if (!Array.isArray(layers)) return undefined;
  for (const layer of layers) {
    if (layer.type === 'symbol') {
      return layer.id;
    }
  }
  return undefined;
}

function setPaintIfChanged(
  map: maplibregl.Map,
  layerId: string,
  property: string,
  value: unknown
): void {
  if (typeof map.setPaintProperty !== 'function') return;
  const current =
    typeof map.getPaintProperty === 'function'
      ? map.getPaintProperty(layerId, property)
      : undefined;
  if (current !== value) {
    map.setPaintProperty(layerId, property, value);
  }
}

/**
 * Upserts the Atlas countries GeoJSON source and earned/planned vector layers
 * (inserted below the first symbol layer when present), and keeps raster / plain
 * fallback layer colors aligned with the active theme.
 */
export function syncAtlasCountryLayers(
  map: maplibregl.Map,
  dataset: CountriesDataset,
  stateByCode: ReadonlyMap<string, AtlasCountryState>,
  isDark: boolean
): void {
  // Keep raster basemap dimming synchronized on theme switch.
  if (map.getLayer(ATLAS_RASTER_LAYER_ID)) {
    const rasterPaint = isDark ? DARK_RASTER_PAINT : LIGHT_RASTER_PAINT;
    setPaintIfChanged(
      map,
      ATLAS_RASTER_LAYER_ID,
      'raster-brightness-max',
      rasterPaint['raster-brightness-max']
    );
    setPaintIfChanged(
      map,
      ATLAS_RASTER_LAYER_ID,
      'raster-saturation',
      rasterPaint['raster-saturation']
    );
    setPaintIfChanged(
      map,
      ATLAS_RASTER_LAYER_ID,
      'raster-contrast',
      rasterPaint['raster-contrast']
    );
  }

  // Keep plain outline fallback layers synchronized on theme switch.
  if (map.getLayer(ATLAS_OCEAN_LAYER_ID)) {
    const plain = isDark ? PLAIN_COLORS.dark : PLAIN_COLORS.light;
    setPaintIfChanged(map, ATLAS_OCEAN_LAYER_ID, 'background-color', plain.ocean);
    if (map.getLayer(ATLAS_BASE_LAND_LAYER_ID)) {
      setPaintIfChanged(map, ATLAS_BASE_LAND_LAYER_ID, 'fill-color', plain.land);
    }
    if (map.getLayer(ATLAS_BASE_BORDERS_LAYER_ID)) {
      setPaintIfChanged(map, ATLAS_BASE_BORDERS_LAYER_ID, 'line-color', plain.border);
    }
  }

  const data = buildCountriesFeatureCollection(dataset, stateByCode, {
    onlyOverlayStates: true,
  });
  const existingSource = map.getSource(ATLAS_COUNTRIES_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;

  if (existingSource && typeof existingSource.setData === 'function') {
    existingSource.setData(data);
  } else {
    map.addSource(ATLAS_COUNTRIES_SOURCE_ID, {
      type: 'geojson',
      data,
    });
  }

  const colors = isDark ? OVERLAY_COLORS.dark : OVERLAY_COLORS.light;
  const beforeId = findFirstLabelLayerId(map);

  if (!map.getLayer(ATLAS_EARNED_FILL_LAYER_ID)) {
    map.addLayer(
      {
        id: ATLAS_EARNED_FILL_LAYER_ID,
        type: 'fill',
        source: ATLAS_COUNTRIES_SOURCE_ID,
        filter: ['==', ['get', 'state'], 'Scratched'],
        paint: {
          'fill-color': colors.earned,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2.2, 0.82, 6.5, 0.24],
        },
      },
      beforeId
    );
  } else {
    setPaintIfChanged(map, ATLAS_EARNED_FILL_LAYER_ID, 'fill-color', colors.earned);
  }

  if (!map.getLayer(ATLAS_EARNED_LINE_LAYER_ID)) {
    map.addLayer(
      {
        id: ATLAS_EARNED_LINE_LAYER_ID,
        type: 'line',
        source: ATLAS_COUNTRIES_SOURCE_ID,
        filter: ['==', ['get', 'state'], 'Scratched'],
        paint: {
          'line-color': colors.earned,
          'line-width': 1.25,
          'line-opacity': 0.78,
        },
      },
      beforeId
    );
  } else {
    setPaintIfChanged(map, ATLAS_EARNED_LINE_LAYER_ID, 'line-color', colors.earned);
  }

  if (!map.getLayer(ATLAS_PLANNED_LINE_LAYER_ID)) {
    map.addLayer(
      {
        id: ATLAS_PLANNED_LINE_LAYER_ID,
        type: 'line',
        source: ATLAS_COUNTRIES_SOURCE_ID,
        filter: ['==', ['get', 'state'], 'Planned'],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': colors.planned,
          'line-width': 1.5,
          'line-dasharray': [3, 2.5],
          'line-opacity': 0.85,
        },
      },
      beforeId
    );
  } else {
    setPaintIfChanged(map, ATLAS_PLANNED_LINE_LAYER_ID, 'line-color', colors.planned);
  }
}
