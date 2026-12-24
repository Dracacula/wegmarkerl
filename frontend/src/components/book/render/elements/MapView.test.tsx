import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCountriesDataCache, loadCountriesData } from '@/components/atlas/countriesData';
import type { JournalTripDto } from '@/lib/types';
import type { MapElement } from '../../domain/chapterDocument';
import { drawJournalMapPlate } from '../mapPlate';
import { MapView } from './MapView';

vi.mock('../mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const element = { id: 'm', type: 'map', x: 0, y: 0, w: 50, h: 50, rotation: 0, zIndex: 1 } as unknown as MapElement;
const trip = { tripId: 't', countries: [], stops: [], days: [] } as unknown as JournalTripDto;
const view = () => <MapView element={element} trip={trip} mode="read" today="2026-12-22" />;

let resized: () => void = () => {};
let width = 200;

describe('MapView', () => {
  beforeEach(() => {
    width = 200;
    vi.mocked(drawJournalMapPlate).mockClear();
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb; } observe() {} disconnect() {} });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ version: 1, source: 's', countries: [] }))));
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  });
  afterEach(() => {
    clearCountriesDataCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws in its first frame when the outlines are already there', async () => {
    await loadCountriesData();
    render(view());
    expect(drawJournalMapPlate).toHaveBeenCalledTimes(1);
  });

  it('waits for the outlines when they are not', async () => {
    render(view());
    expect(drawJournalMapPlate).not.toHaveBeenCalled();
    await act(async () => void (await loadCountriesData()));
    expect(drawJournalMapPlate).toHaveBeenCalledTimes(1);
  });

  it('draws again only when its size changed', async () => {
    await loadCountriesData();
    render(view());
    resized();
    expect(drawJournalMapPlate).toHaveBeenCalledTimes(1);
    width = 300;
    resized();
    expect(drawJournalMapPlate).toHaveBeenCalledTimes(2);
  });
});
