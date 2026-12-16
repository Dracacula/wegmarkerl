import { describe, expect, it } from 'vitest';
import {
  areaMaxZoom,
  buildTileSource,
  buildViewportUrl,
  googleAttributionOptions,
  googleZoomToMapZoom,
  isPmTilesUrl,
  isVectorStyleUrl,
  sanitizeAttribution,
} from './mapSource';
import { buildPmTilesStyle } from './pmtilesStyle';
import type { PublicConfigDto } from '@/lib/types';

const base: PublicConfigDto = {
  osmTileUrl: 'https://tiles.example.org/{z}/{x}/{y}.png',
  osmTileAttribution: '© Example',
  defaultUnits: 'km',
  maxUploadMb: 20,
  weatherEnabled: true,
  defaultTemperatureUnit: 'c',
  mapProvider: 'osm',
  googleMapType: 'roadmap',
  tileMaxZoom: 19,
};

describe('buildTileSource', () => {
  it('uses the configured OSM raster tile URL and attribution', () => {
    const src = buildTileSource(base, 'en', undefined, 'https://wegmarkerl.local');
    expect(src).toEqual({
      isGoogle: false,
      isVector: false,
      tileUrl: 'https://tiles.example.org/{z}/{x}/{y}.png',
      attribution: '© Example',
      maxZoom: 19,
    });
  });

  it('falls back to OpenFreeMap Liberty vector style when config is missing or empty', () => {
    const src = buildTileSource(undefined, 'en', undefined, 'https://wegmarkerl.local');
    expect(src.tileUrl).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(src.attribution).toBe('© OpenFreeMap · © OpenStreetMap contributors');
    expect(src.isGoogle).toBe(false);
    expect(src.isVector).toBe(true);
  });

  it('detects vector style URLs vs raster tile templates', () => {
    expect(isVectorStyleUrl('https://tiles.openfreemap.org/styles/liberty')).toBe(true);
    expect(isVectorStyleUrl('https://tiles.example.org/style/basic')).toBe(true);
    expect(isVectorStyleUrl('https://maps.example.org/style.json?v=2')).toBe(true);
    expect(isVectorStyleUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png')).toBe(false);
    expect(isVectorStyleUrl('https://tiles.example.org/styles/{z}/{x}/{y}.png')).toBe(false);
  });

  it('switches OpenFreeMap Liberty to its dark vector style when dark theme is active', () => {
    const light = buildTileSource(undefined, 'en', undefined, 'https://wegmarkerl.local', 'light');
    const dark = buildTileSource(undefined, 'en', undefined, 'https://wegmarkerl.local', 'dark');
    expect(light.tileUrl).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(dark.tileUrl).toBe('https://tiles.openfreemap.org/styles/dark');
    expect(dark.isVector).toBe(true);

    // If the dark variant URL was saved, light mode still resolves back to the light preset.
    const savedDarkInLight = buildTileSource(
      { ...base, osmTileUrl: 'https://tiles.openfreemap.org/styles/dark', tileMaxZoom: 12 },
      'en',
      undefined,
      'https://wegmarkerl.local',
      'light'
    );
    expect(savedDarkInLight.tileUrl).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(savedDarkInLight.maxZoom).toBe(19);
  });

  it('recognizes same-origin PMTiles URLs, appends share token, and builds Protomaps style', () => {
    expect(isPmTilesUrl('/api/map/selfhosted/region.pmtiles')).toBe(true);
    expect(isPmTilesUrl('pmtiles:///api/map/selfhosted/region.pmtiles')).toBe(true);
    expect(isPmTilesUrl('https://tiles.openfreemap.org/styles/liberty')).toBe(false);

    const src = buildTileSource(
      { ...base, osmTileUrl: '/api/map/selfhosted/region.pmtiles', osmTileAttribution: '© OSM' },
      'de',
      'tok 1',
      'https://wegmarkerl.local',
      'dark'
    );
    expect(src.isVector).toBe(true);
    expect(src.isPmTiles).toBe(true);
    expect(src.tileUrl).toBe('pmtiles://https://wegmarkerl.local/api/map/selfhosted/region.pmtiles?share=tok%201');

    const localStyle = buildPmTilesStyle(src, {
      theme: 'dark',
      lang: 'de',
      origin: 'https://wegmarkerl.local',
      shareToken: 'tok 1',
      hasLocalFonts: true,
    });
    expect(localStyle.glyphs).toBe(
      'https://wegmarkerl.local/api/map/selfhosted/fonts/{fontstack}/{range}.pbf?share=tok%201'
    );
    expect(localStyle.sprite).toBeUndefined();
    expect(localStyle.layers.length).toBeGreaterThan(20);
    const hasIconImage = localStyle.layers.some(
      (l) => l.type === 'symbol' && l.layout && 'icon-image' in l.layout
    );
    expect(hasIconImage).toBe(false);

    const remoteFontsStyle = buildPmTilesStyle(src, {
      theme: 'light',
      lang: 'en',
      origin: 'https://wegmarkerl.local',
      hasLocalFonts: false,
    });
    expect(remoteFontsStyle.glyphs).toContain('protomaps.github.io/basemaps-assets/fonts');
    expect(remoteFontsStyle.sprite).toBe(
      'https://protomaps.github.io/basemaps-assets/sprites/v4/light'
    );

    const remoteDarkStyle = buildPmTilesStyle(src, {
      theme: 'dark',
      lang: 'en',
      origin: 'https://wegmarkerl.local',
      hasLocalFonts: false,
    });
    expect(remoteDarkStyle.sprite).toBe(
      'https://protomaps.github.io/basemaps-assets/sprites/v4/dark'
    );
  });

  it('routes Google tiles through the backend proxy with an absolute URL and language', () => {
    const src = buildTileSource({ ...base, mapProvider: 'google' }, 'de', undefined, 'https://wegmarkerl.local');
    expect(src.isGoogle).toBe(true);
    expect(src.isVector).toBe(false);
    expect(src.tileUrl).toBe('https://wegmarkerl.local/api/map/tiles/{z}/{x}/{y}?lang=de&type=roadmap');
    expect(src.tileUrl).not.toContain('key=');
    expect(src.maxZoom).toBe(22);
  });

  it('uses the admin max zoom for a custom tile server', () => {
    expect(buildTileSource({ ...base, tileMaxZoom: 15 }, 'en', undefined, 'https://wegmarkerl.local').maxZoom).toBe(15);
  });

  it('uses the fixed max zoom of a built-in style whatever the saved value', () => {
    const topo = { ...base, osmTileUrl: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', tileMaxZoom: 12 };
    expect(buildTileSource(topo, 'en', undefined, 'https://wegmarkerl.local').maxZoom).toBe(17);
    expect(buildTileSource(undefined, 'en', undefined, 'https://wegmarkerl.local').maxZoom).toBe(19);
  });

  it('adds the encoded share token for shared trip viewers', () => {
    const src = buildTileSource({ ...base, mapProvider: 'google' }, 'en', 'a b&c', 'https://wegmarkerl.local');
    expect(src.tileUrl).toBe('https://wegmarkerl.local/api/map/tiles/{z}/{x}/{y}?lang=en&type=roadmap&share=a%20b%26c');
  });

  it('sanitizes HTML tags and scripts out of custom attribution (SEC-26)', () => {
    const malicious = {
      ...base,
      osmTileAttribution: '<img src=x onerror=alert(1)><style>body{display:none}</style>© OSM <a href="javascript:alert(1)">contributors</a>',
    };
    const src = buildTileSource(malicious, 'en', undefined, 'https://wegmarkerl.local');
    expect(src.attribution).toBe('© OSM contributors');
    expect(src.attribution).not.toContain('<');
    expect(src.attribution).not.toContain('onerror');
  });
});

describe('sanitizeAttribution', () => {
  it('strips script, style, img, and unclosed tags and escapes HTML metacharacters', () => {
    expect(sanitizeAttribution('<script>alert(1)</script>© OpenStreetMap')).toBe('© OpenStreetMap');
    expect(sanitizeAttribution('<img src=x onerror=alert(1)>Map data &copy; 2026')).toBe('Map data © 2026');
    expect(sanitizeAttribution('A & B <svg onload=x>')).toBe('A &amp; B');
    expect(sanitizeAttribution('<style>*{color:red}</style>')).toBe('');
  });
});

describe('Google map type', () => {
  it('changes the tile URL so cached tiles of the previous type are not reused', () => {
    const road = buildTileSource({ ...base, mapProvider: 'google', googleMapType: 'roadmap' }, 'en', undefined, '');
    const sat = buildTileSource({ ...base, mapProvider: 'google', googleMapType: 'satellite' }, 'en', undefined, '');
    expect(sat.tileUrl).toContain('type=satellite');
    expect(sat.tileUrl).not.toBe(road.tileUrl);
  });
});

describe('googleAttributionOptions', () => {
  it('keeps the Google attribution expanded and strips any HTML from proxied copyright text', () => {
    expect(googleAttributionOptions('Google · Map data ©2026')).toEqual({
      compact: false,
      customAttribution: 'Google · Map data ©2026',
    });
    expect(googleAttributionOptions('Google · <img src=x onerror=alert(1)>©2026')).toEqual({
      compact: false,
      customAttribution: 'Google · ©2026',
    });
  });
});

describe('buildViewportUrl', () => {
  it('encodes bounds, Google zoom, language and share token', () => {
    const url = buildViewportUrl(
      { zoom: 12.7, north: 48.3, south: 48.1, east: 16.5, west: 16.2 },
      'en',
      'tok'
    );
    // Map zoom counts 512px tiles; Google's 256px tiles are one level deeper
    expect(url).toBe('/api/map/viewport?zoom=13&north=48.3&south=48.1&east=16.5&west=16.2&lang=en&share=tok');
  });

  it('clamps bounds to valid latitude/longitude ranges', () => {
    const url = buildViewportUrl({ zoom: 1, north: 95, south: -95, east: 200, west: -200 }, 'de');
    expect(url).toBe('/api/map/viewport?zoom=2&north=90&south=-90&east=180&west=-180&lang=de');
  });

  it('never asks Google for a zoom beyond 22', () => {
    expect(buildViewportUrl({ zoom: 21.6, north: 1, south: 0, east: 1, west: 0 }, 'en')).toContain('zoom=22&');
  });
});

describe('areaMaxZoom', () => {
  const rects = [
    { maxZoom: 19, north: 90, south: -90, east: 180, west: -180 },
    { maxZoom: 9, north: 48.5, south: 48.0, east: 16.6, west: 16.0 },
  ];

  it('uses the smallest Google area around the centre', () => {
    expect(areaMaxZoom(rects, 16.3, 48.2)).toBe(9);
    expect(areaMaxZoom(rects, 2.35, 48.85)).toBe(19);
  });

  it('knows nothing when no area covers the centre, so the current limit stays', () => {
    expect(areaMaxZoom([rects[1]], 2.35, 48.85)).toBeNull();
    expect(areaMaxZoom([], 16.3, 48.2)).toBeNull();
  });
});

describe('googleZoomToMapZoom', () => {
  it('turns Google tile zoom into map zoom, so the map never asks for tiles past Google\'s limit', () => {
    expect(googleZoomToMapZoom(16)).toBe(15);
    expect(googleZoomToMapZoom(22)).toBe(21);
    expect(googleZoomToMapZoom(0)).toBe(0);
  });
});
