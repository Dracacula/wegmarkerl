import maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { layers as protomapsLayers, namedFlavor } from '@protomaps/basemaps';
import type { TileSource } from './mapSource';

const DEFAULT_PROTOMAPS_GLYPHS_URL =
  'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf';

const DEFAULT_PROTOMAPS_SPRITE_BASE_URL =
  'https://protomaps.github.io/basemaps-assets/sprites/v4';

const TRANSPARENT_1X1_IMAGE = {
  width: 1,
  height: 1,
  data: new Uint8Array([0, 0, 0, 0]),
};

let pmtilesProtocolRegistered = false;

/**
 * Registers the `pmtiles://` protocol handler with MapLibre GL JS once per page session.
 * Evicts poisoned archive cache entries on non-abort failures so transient network errors
 * never permanently wedge subsequent map loads. Safe in unit tests where `maplibre-gl` is mocked.
 */
export function ensurePmTilesProtocol(): void {
  if (pmtilesProtocolRegistered) return;
  if (typeof maplibregl.addProtocol !== 'function') return;
  const protocol = new Protocol();
  maplibregl.addProtocol('pmtiles', async (params, abortController) => {
    try {
      return await protocol.tilev4(params, abortController);
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      if (!isAbort) {
        const match = /^pmtiles:\/\/(.+?)(?:\/\d+\/\d+\/\d+)?$/.exec(params.url);
        if (match) {
          protocol.tiles.delete(match[1]);
        }
      }
      throw err;
    }
  });
  pmtilesProtocolRegistered = true;
}

/**
 * Registers a defensive `styleimagemissing` listener on a MapLibre map so offline or custom
 * vector styles referencing an unavailable sprite icon silently fall back to an empty 1x1
 * pixel instead of spamming console warnings on every frame.
 */
export function attachMissingStyleImageFallback(map: maplibregl.Map): () => void {
  const handleMissing = (e: { id?: string }) => {
    const id = e?.id;
    if (!id) return;
    if (typeof map.hasImage === 'function' && map.hasImage(id)) return;
    if (typeof map.addImage === 'function') {
      try {
        map.addImage(id, TRANSPARENT_1X1_IMAGE);
      } catch {
        // Ignore if the style is mid-teardown
      }
    }
  };
  map.on('styleimagemissing', handleMissing);
  return () => {
    map.off('styleimagemissing', handleMissing);
  };
}

function stripSymbolIcons(
  layers: maplibregl.LayerSpecification[]
): maplibregl.LayerSpecification[] {
  return layers.map((layer) => {
    if (layer.type !== 'symbol' || !layer.layout || !('icon-image' in layer.layout)) {
      return layer;
    }
    const nextLayout = { ...layer.layout } as Record<string, unknown>;
    delete nextLayout['icon-image'];
    return {
      ...layer,
      layout: nextLayout,
    } as maplibregl.LayerSpecification;
  });
}

export interface PmTilesStyleOptions {
  theme: 'light' | 'dark';
  lang: 'de' | 'en';
  origin: string;
  shareToken?: string;
  hasLocalFonts?: boolean;
  globe?: boolean;
}

/**
 * Builds an inline MapLibre StyleSpecification backed by a PMTiles vector archive using
 * Protomaps basemap layers (`light` or `dark` flavor). Uses same-origin `/api/map/selfhosted/fonts`
 * when the deployment mounts local Noto Sans glyph PBFs (and strips external sprites to keep
 * traffic 100% self-hosted); otherwise loads matching Protomaps v4 glyphs and sprites.
 */
export function buildPmTilesStyle(
  source: Pick<TileSource, 'tileUrl' | 'attribution'>,
  options: PmTilesStyleOptions
): maplibregl.StyleSpecification {
  ensurePmTilesProtocol();

  const shareQuery = options.shareToken
    ? `?share=${encodeURIComponent(options.shareToken)}`
    : '';
  const useLocalAssets = Boolean(options.hasLocalFonts && options.origin);
  const glyphs = useLocalAssets
    ? `${options.origin}/api/map/selfhosted/fonts/{fontstack}/{range}.pbf${shareQuery}`
    : DEFAULT_PROTOMAPS_GLYPHS_URL;

  const flavorName = options.theme === 'dark' ? 'dark' : 'light';
  const flavor = namedFlavor(flavorName);
  const rawLayers = protomapsLayers('protomaps', flavor, {
    lang: options.lang,
  }) as maplibregl.LayerSpecification[];
  const styleLayers = useLocalAssets ? stripSymbolIcons(rawLayers) : rawLayers;

  return {
    version: 8,
    ...(options.globe ? { projection: { type: 'globe' as const } } : {}),
    glyphs,
    ...(useLocalAssets
      ? {}
      : { sprite: `${DEFAULT_PROTOMAPS_SPRITE_BASE_URL}/${flavorName}` }),
    sources: {
      protomaps: {
        type: 'vector',
        url: source.tileUrl,
        attribution: source.attribution,
      },
    },
    layers: styleLayers,
  };
}
