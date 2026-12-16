import type { MaxZoomRect, PublicConfigDto } from '@/lib/types';
import { TILE_PRESETS } from './mapPresets';

export const DEFAULT_TILE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_ATTRIBUTION = '© OpenFreeMap · © OpenStreetMap contributors';

export interface TileSource {
  isGoogle: boolean;
  isVector: boolean;
  isPmTiles?: boolean;
  tileUrl: string;
  attribution: string;
  maxZoom: number;
}

/**
 * Detects whether a basemap URL targets a PMTiles archive (e.g. `/api/map/selfhosted/region.pmtiles`,
 * `pmtiles://...`, or `https://.../region.pmtiles`).
 */
export function isPmTilesUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^pmtiles:\/\//i.test(trimmed) || /\.pmtiles(?:\?.*)?$/i.test(trimmed);
}

/**
 * Detects whether a basemap URL is a MapLibre vector style URL (e.g. OpenFreeMap
 * `/styles/liberty`, Martin `/style/<id>`, PMTiles archives, or `*.json`) rather than a raster
 * `{z}/{x}/{y}` template.
 */
export function isVectorStyleUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/\{[zxy]\}/i.test(trimmed)) return false;
  if (isPmTilesUrl(trimmed)) return true;
  return /\/styles?\/[^/]+(?:\/?|\?.*)$/i.test(trimmed) || /\.json(?:\?.*)?$/i.test(trimmed);
}

/**
 * Strips all HTML tags, dangerous blocks, and control characters from map
 * attribution / Google copyright strings before MapLibre assigns them via innerHTML
 * (SEC-26). Returns plain, HTML-escaped text only.
 */
export function sanitizeAttribution(raw: string | null | undefined): string {
  if (!raw) return '';
  const stripped = raw
    .replace(/<(script|style|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>?/g, ' ')
    .replace(/&copy;|&#169;|&#x0*a9;/gi, '©')
    .replace(/&middot;|&#183;/gi, '·')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return stripped
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Map source for the trip map. Google tiles always go through the Wegmarkerl backend
 * proxy (the API key stays on the server); shared viewers pass their share token.
 * OpenFreeMap / custom vector style URLs load natively as MapLibre styles, while
 * raster `{z}/{x}/{y}` templates are wrapped in a raster style spec.
 */
export function buildTileSource(
  config: PublicConfigDto | undefined,
  lang: 'de' | 'en',
  shareToken: string | undefined,
  origin: string,
  theme: 'light' | 'dark' = 'light'
): TileSource {
  if (config?.mapProvider === 'google') {
    const share = shareToken ? `&share=${encodeURIComponent(shareToken)}` : '';
    return {
      isGoogle: true,
      isVector: false,
      // `type` is ignored by the server; it only busts browser/MapLibre caches when the admin
      // switches between roadmap, satellite, hybrid and terrain.
      tileUrl: `${origin}/api/map/tiles/{z}/{x}/{y}?lang=${lang}&type=${config.googleMapType}${share}`,
      attribution: 'Google',
      maxZoom: 22,
    };
  }
  const configuredTileUrl = config?.osmTileUrl?.trim() || DEFAULT_TILE_URL;
  // Built-in styles have fixed limits; a custom server uses the admin's "Max zoom".
  const preset = TILE_PRESETS.find((p) => p.url === configuredTileUrl || p.darkUrl === configuredTileUrl);
  const safeAttribution = sanitizeAttribution(config?.osmTileAttribution) || DEFAULT_ATTRIBUTION;

  if (!preset && isPmTilesUrl(configuredTileUrl)) {
    let rawUrl = configuredTileUrl.replace(/^pmtiles:\/\//i, '');
    if (rawUrl.startsWith('/')) {
      const share = shareToken ? `${rawUrl.includes('?') ? '&' : '?'}share=${encodeURIComponent(shareToken)}` : '';
      rawUrl = `${origin}${rawUrl}${share}`;
    }
    return {
      isGoogle: false,
      isVector: true,
      isPmTiles: true,
      tileUrl: `pmtiles://${rawUrl}`,
      attribution: safeAttribution,
      maxZoom: config?.tileMaxZoom ?? 19,
    };
  }

  const tileUrl = preset
    ? theme === 'dark' && preset.darkUrl
      ? preset.darkUrl
      : preset.url
    : configuredTileUrl;
  return {
    isGoogle: false,
    isVector: preset ? preset.kind === 'vector' : isVectorStyleUrl(tileUrl),
    tileUrl,
    attribution: safeAttribution,
    maxZoom: preset?.maxZoom ?? config?.tileMaxZoom ?? 19,
  };
}

/** Google Map Tiles require visible attribution, so never collapse it to an info button. */
export function googleAttributionOptions(text: string): { compact: false; customAttribution: string } {
  return { compact: false, customAttribution: sanitizeAttribution(text) || 'Google' };
}

export interface ViewportBounds {
  zoom: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * URL for the Google copyright text and zoom areas of the visible area (Map Tiles API viewport
 * info). `bounds.zoom` is the map's zoom; Google is asked at its own, one level deeper.
 */
export function buildViewportUrl(
  bounds: ViewportBounds,
  lang: 'de' | 'en',
  shareToken?: string
): string {
  const params = new URLSearchParams({
    zoom: String(clamp(Math.floor(bounds.zoom) + 1, 0, 22)),
    north: String(clamp(bounds.north, -90, 90)),
    south: String(clamp(bounds.south, -90, 90)),
    east: String(clamp(bounds.east, -180, 180)),
    west: String(clamp(bounds.west, -180, 180)),
    lang,
  });
  if (shareToken) params.set('share', shareToken);
  return `/api/map/viewport?${params.toString()}`;
}

export type { MaxZoomRect };

/**
 * Deepest Google zoom at a point: the smallest of Google's areas containing it (overlaps are not
 * documented; the server uses the same rule). null when no known area covers the point.
 */
export function areaMaxZoom(rects: MaxZoomRect[], lng: number, lat: number): number | null {
  let best: MaxZoomRect | null = null;
  let bestArea = Infinity;
  for (const r of rects) {
    if (lat > r.north || lat < r.south || lng > r.east || lng < r.west) continue;
    const area = (r.north - r.south) * (r.east - r.west);
    if (area < bestArea) {
      bestArea = area;
      best = r;
    }
  }
  return best ? best.maxZoom : null;
}

/**
 * MapLibre's zoom counts 512px tiles, Google's (and our raster source's) 256px tiles, so Google
 * zoom z is map zoom z - 1. Without this the map would ask for tiles one level past Google's limit.
 */
export function googleZoomToMapZoom(z: number): number {
  return Math.max(0, z - 1);
}
