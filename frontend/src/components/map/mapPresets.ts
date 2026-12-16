import type { MapProvider } from '@/lib/types';

export type BasemapPresetId =
  | 'openfreemap'
  | 'osm'
  | 'opentopomap'
  | 'custom'
  | 'google';

export interface TilePreset {
  id: Exclude<BasemapPresetId, 'custom' | 'google'>;
  label: string;
  url: string;
  /** Optional dark-theme vector style variant automatically used when dark mode is active. */
  darkUrl?: string;
  attribution: string;
  /** Deepest zoom the tile server serves; the map enlarges these tiles beyond it. */
  maxZoom: number;
  /** Vector style JSON URL (loaded natively by MapLibre) vs raster {z}/{x}/{y} tiles. */
  kind: 'vector' | 'raster';
}

/** Free, keyless basemaps the admin can pick without typing a tile or style URL. */
export const TILE_PRESETS: TilePreset[] = [
  {
    id: 'openfreemap',
    label: 'OpenFreeMap (Liberty)',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    darkUrl: 'https://tiles.openfreemap.org/styles/dark',
    attribution: '© OpenFreeMap · © OpenStreetMap contributors',
    maxZoom: 19,
    kind: 'vector',
  },
  {
    id: 'osm',
    label: 'OpenStreetMap (Raster)',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19,
    kind: 'raster',
  },
  {
    id: 'opentopomap',
    label: 'OpenTopoMap',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap contributors, SRTM · © OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
    kind: 'raster',
  },
];

export function resolveBasemapPreset(mapProvider: MapProvider, tileUrl: string): BasemapPresetId {
  if (mapProvider === 'google') return 'google';
  const trimmed = tileUrl.trim();
  const match = TILE_PRESETS.find((p) => p.url === trimmed || p.darkUrl === trimmed);
  return match ? match.id : 'custom';
}
