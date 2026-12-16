import { describe, expect, it } from 'vitest';
import { TILE_PRESETS, resolveBasemapPreset } from './mapPresets';

describe('resolveBasemapPreset', () => {
  it('returns google whenever the Google provider is active', () => {
    expect(resolveBasemapPreset('google', TILE_PRESETS[0].url)).toBe('google');
  });

  it('recognises each built-in tile preset by URL and dark variant', () => {
    for (const preset of TILE_PRESETS) {
      expect(resolveBasemapPreset('osm', preset.url)).toBe(preset.id);
      if (preset.darkUrl) {
        expect(resolveBasemapPreset('osm', preset.darkUrl)).toBe(preset.id);
      }
    }
  });

  it('treats unknown or edited tile URLs as custom', () => {
    expect(resolveBasemapPreset('osm', 'https://my.tiles/{z}/{x}/{y}.png')).toBe('custom');
    expect(resolveBasemapPreset('osm', '')).toBe('custom');
  });

  it('includes OpenFreeMap Liberty as the default vector preset with attribution', () => {
    expect(TILE_PRESETS[0]).toMatchObject({
      id: 'openfreemap',
      url: 'https://tiles.openfreemap.org/styles/liberty',
      attribution: '© OpenFreeMap · © OpenStreetMap contributors',
      kind: 'vector',
    });
    expect(TILE_PRESETS.every((p) => p.attribution.length > 0)).toBe(true);
  });

  it('offers only keyless styles, each with its verified max zoom', () => {
    expect(TILE_PRESETS.map((p) => [p.id, p.maxZoom, p.kind])).toEqual([
      ['openfreemap', 19, 'vector'],
      ['osm', 19, 'raster'],
      ['opentopomap', 17, 'raster'],
    ]);
  });
});
