import { useCallback, useEffect, useState } from 'react';
import type { ErrorEvent, LngLatBounds, Map as MapLibreMap, MapSourceDataEvent, StyleSpecification } from 'maplibre-gl';
import { isPhoneOffline, usePhoneOffline } from '@/lib/connection';

interface TilePosition {
  z: number;
  x: number;
  y: number;
}

/** Tiles of other zoom steps stay in the map's memory but are not what is on the screen. */
const VISIBLE_ZOOM_STEPS = 2;
const EMPTY_STYLE: StyleSpecification = { version: 8, sources: {}, layers: [] };

const keyOf = ({ z, x, y }: TilePosition) => `${z}/${x}/${y}`;

function positionOf(event: object): TilePosition | undefined {
  return (event as { tile?: { tileID?: { canonical?: TilePosition } } }).tile?.tileID?.canonical;
}

const longitudeOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latitudeOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

export function isTileInView(tile: TilePosition, bounds: Pick<LngLatBounds, 'getWest' | 'getEast' | 'getSouth' | 'getNorth'>, zoom: number): boolean {
  return (
    Math.abs(tile.z - zoom) < VISIBLE_ZOOM_STEPS &&
    longitudeOf(tile.x, tile.z) < bounds.getEast() &&
    longitudeOf(tile.x + 1, tile.z) > bounds.getWest() &&
    latitudeOf(tile.y + 1, tile.z) < bounds.getNorth() &&
    latitudeOf(tile.y, tile.z) > bounds.getSouth()
  );
}

/**
 * Whether part of the map in view is missing because the phone is offline. `attempt` changes when the connection is
 * back: the map does not ask again for what it missed, so it has to be built anew.
 */
export function useMissingTiles() {
  const offline = usePhoneOffline();
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (offline || !missing) return;
    setMissing(false);
    setAttempt((count) => count + 1);
  }, [offline, missing]);

  const watchTiles = useCallback((map: MapLibreMap) => {
    const failed = new Map<string, TilePosition>();
    let styleLoaded = false;
    let mapFailed = false;

    const refresh = () => {
      const bounds = map.getBounds();
      const zoom = map.getZoom();
      setMissing(mapFailed || [...failed.values()].some((tile) => isTileInView(tile, bounds, zoom)));
    };
    const onStyleLoad = () => {
      styleLoaded = true;
    };
    const onError = (event: ErrorEvent) => {
      if (!isPhoneOffline()) {
        // The map only reports its errors itself while nobody listens.
        console.error(event.error);
        return;
      }
      const tile = positionOf(event);
      if (tile) {
        failed.set(keyOf(tile), tile);
      } else if (!mapFailed) {
        mapFailed = true;
        // Without any style the map would never be ready, and the route lines would be missing too.
        if (!styleLoaded) map.setStyle(EMPTY_STYLE);
      }
      refresh();
    };
    const onData = (event: MapSourceDataEvent) => {
      const tile = positionOf(event);
      if (tile && failed.delete(keyOf(tile))) refresh();
    };

    map.on('style.load', onStyleLoad);
    map.on('error', onError);
    map.on('sourcedata', onData);
    map.on('moveend', refresh);
    return () => {
      map.off('style.load', onStyleLoad);
      map.off('error', onError);
      map.off('sourcedata', onData);
      map.off('moveend', refresh);
    };
  }, []);

  return { missing, attempt, watchTiles };
}
