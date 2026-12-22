export type LngLat = [number, number];
export type BBox = [number, number, number, number]; // [west, south, east, north]

export interface CountryPolygon {
  mainland: boolean;
  countsForProgress: boolean;
  bbox: BBox;
  rings: LngLat[][]; // rings[0] outer, rings[1..] holes
}

export interface CountryGeometry {
  code: string;
  bbox: BBox;
  mainlandBbox: BBox; // may have east > 180 for antimeridian-crossing countries (RU, FJ)
  label: LngLat;
  polygons: CountryPolygon[];
}

export interface CountriesDataset {
  version: number;
  source: string;
  countries: CountryGeometry[];
  byCode: Map<string, CountryGeometry>;
}

interface RawCountriesPayload {
  version: number;
  source: string;
  countries: CountryGeometry[];
}

const COUNTRIES_DATA_URL = '/data/countries.json';

let cachedPromise: Promise<CountriesDataset> | null = null;
let loadedDataset: CountriesDataset | null = null;

/** The dataset once it has loaded, for callers that must draw in their first frame. */
export function loadedCountriesData(): CountriesDataset | null {
  return loadedDataset;
}

export function loadCountriesData(): Promise<CountriesDataset> {
  if (cachedPromise) {
    return cachedPromise;
  }

  const pending = fetch(COUNTRIES_DATA_URL)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Failed to load countries dataset (${response.status})`);
      }
      const raw = (await response.json()) as RawCountriesPayload;
      const countries = Array.isArray(raw.countries) ? raw.countries : [];
      const byCode = new Map<string, CountryGeometry>();
      for (const country of countries) {
        byCode.set(country.code, country);
      }
      loadedDataset = {
        version: raw.version,
        source: raw.source,
        countries,
        byCode,
      };
      return loadedDataset;
    })
    .catch((error: unknown) => {
      // Allow retrying on subsequent calls if a transient network failure occurred.
      if (cachedPromise === pending) {
        cachedPromise = null;
      }
      throw error;
    });

  cachedPromise = pending;
  return pending;
}

export function clearCountriesDataCache(): void {
  cachedPromise = null;
  loadedDataset = null;
}
