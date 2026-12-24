import type { JournalStopDto, JournalTripDto } from '@/lib/types';
import type { CountriesDataset, CountryGeometry } from '@/components/atlas/countriesData';
import { MAP_PLATE_PALETTE } from '../config/mapPlate';
import { fitPlate, type GeoPoint } from '../domain/plateProjection';
import { drawCountries } from './mapLayers/countries';
import { drawCountryNames, drawStopLabels } from './mapLayers/labels';
import { drawRoute, drawStops } from './mapLayers/route';
import { drawPlateBorder, prepareCanvas } from './mapLayers/surface';

export interface JournalMapPlateParams {
  dataset: CountriesDataset;
  trip: JournalTripDto;
  isDark: boolean;
  countryNames?: ReadonlyMap<string, string>;
  renderScale?: number;
}

type LocatedStop = JournalStopDto & GeoPoint;

function isLocated(stop: JournalStopDto): stop is LocatedStop {
  return Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude) && Math.abs(stop.latitude!) <= 90;
}

function visitedCountries(dataset: CountriesDataset, trip: JournalTripDto): CountryGeometry[] {
  const found = new Map<string, CountryGeometry>();
  for (const { code } of trip.countries) {
    const upper = code.trim().toUpperCase();
    if (!upper || found.has(upper)) continue;
    const country = dataset.byCode.get(code) ?? dataset.byCode.get(upper);
    if (country) found.set(country.code.toUpperCase(), country);
  }
  return [...found.values()];
}

export function drawJournalMapPlate(canvas: HTMLCanvasElement, params: JournalMapPlateParams): void {
  const surface = prepareCanvas(canvas, params.renderScale);
  if (!surface) return;

  const { ctx, width, height } = surface;
  const { dataset, trip, isDark, countryNames } = params;
  const palette = MAP_PLATE_PALETTE[isDark ? 'dark' : 'light'];
  ctx.fillStyle = palette.land;
  ctx.fillRect(0, 0, width, height);

  const countries = visitedCountries(dataset, trip);
  const located = trip.stops.filter(isLocated);
  if (countries.length === 0 && located.length === 0) {
    drawPlateBorder(surface, palette);
    return;
  }

  const { projector, stopLngs } = fitPlate(countries.map((country) => country.mainlandBbox), located, surface);
  const stops = located.map((stop, i) => ({
    ...stop,
    alignedLng: stopLngs[i],
    point: projector.project(stopLngs[i], stop.latitude),
  }));

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  drawCountries(ctx, dataset.countries, countries, projector, palette);
  drawRoute(ctx, stops, projector, palette);
  drawStops(ctx, stops, palette);
  if (stops.length > 0) drawStopLabels(ctx, stops, surface, palette);
  else if (countryNames) drawCountryNames(ctx, countries, countryNames, projector, palette);
  ctx.restore();
  drawPlateBorder(surface, palette);
}
