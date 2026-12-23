export interface MapPlatePalette {
  land: string;
  neighborFill: string;
  neighborStroke: string;
  countryFills: readonly string[];
  countryStroke: string;
  ink: string;
  casing: string;
  stop: string;
  border: string;
}

export const MAP_PLATE_PALETTE: Readonly<Record<'light' | 'dark', MapPlatePalette>> = {
  light: {
    land: '#EFECE4',
    neighborFill: 'rgba(21, 34, 43, 0.035)',
    neighborStroke: 'rgb(21 34 43 / 0.16)',
    countryFills: ['#1B5E4B', '#4F9A84'],
    countryStroke: '#174F40',
    ink: '#15222B',
    casing: 'rgba(255, 253, 248, 0.92)',
    stop: '#C97A16',
    border: 'rgba(21, 34, 43, 0.12)',
  },
  dark: {
    land: '#1B242B',
    neighborFill: 'rgba(230, 236, 239, 0.045)',
    neighborStroke: 'rgb(230 236 239 / 0.18)',
    countryFills: ['#3DAE8B', '#2A8268'],
    countryStroke: '#6FCBAA',
    ink: '#E6ECEF',
    casing: 'rgba(18, 25, 31, 0.92)',
    stop: '#E5A94C',
    border: 'rgba(230, 236, 239, 0.14)',
  },
};

export const PLATE_VIEW = {
  maxBackingScale: 4,
  maxMercatorLat: 83,
  minSpanDeg: 0.6,
  padding: { ratio: 0.14, min: 16 },
} as const;

export const PLATE_ARC = { stepDeg: 2.5, maxSteps: 32 } as const;

export const PLATE_LINES = {
  neighbor: 0.75,
  country: 1.25,
  border: 1,
  route: { casing: 3.5, ink: 1.75, dash: [5, 5], dashedAlpha: 0.88 },
} as const;

export const PLATE_STOP = { radius: 3.5, casing: 1.25 } as const;

const LABEL_FAMILY = '"Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif';

export const PLATE_LABEL = {
  font: { stop: `600 10.5px ${LABEL_FAMILY}`, country: `600 11px ${LABEL_FAMILY}` },
  casing: 3,
  maxChars: 22,
  fallbackCharWidth: 6,
  offset: { x: 7, y: -1 },
  edge: { x: 8, y: 10 },
  minDistance: 14,
  gap: 4,
} as const;
