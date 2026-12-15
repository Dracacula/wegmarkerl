import {
  Bed,
  Binoculars,
  Calendar,
  Camera,
  Car,
  Compass,
  FileText,
  Footprints,
  Landmark,
  MapPin,
  Mountain,
  Plane,
  ShoppingBag,
  TrainFront,
  Trees,
  Utensils,
  Bike,
  Bus,
  Route,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CategoryDto, DistanceUnit, TravelMode } from './types';
import type { TFunction } from 'i18next';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  landmark: Landmark,
  camera: Camera,
  binoculars: Binoculars,
  bed: Bed,
  utensils: Utensils,
  train: TrainFront,
  plane: Plane,
  bus: Bus,
  calendar: Calendar,
  trees: Trees,
  mountain: Mountain,
  'shopping-bag': ShoppingBag,
  'file-text': FileText,
  compass: Compass,
  'map-pin': MapPin,
};

export const CATEGORY_ICON_OPTIONS = Object.keys(CATEGORY_ICON_MAP);

export const CATEGORY_COLOR_PRESETS = [
  '#1B5E4B',
  '#2D6A9F',
  '#C97A16',
  '#8C4A9E',
  '#B83B2E',
  '#2E7D32',
  '#5A6B78',
  '#0F766E',
];

type Rgb = [number, number, number];

const WHITE_RGB: Rgb = [255, 255, 255];
const DARK_INK_RGB: Rgb = [14, 20, 25]; // #0E1419
const DARK_SURFACE_ELEVATED_RGB: Rgb = [27, 38, 47]; // #1B262F
const LIGHT_MIX_TARGET_RGB: Rgb = [240, 245, 248]; // #F0F5F8
const DARK_MIX_TARGET_RGB: Rgb = [21, 34, 43]; // #15222B

function parseHexRgb(color: string | null | undefined): Rgb | null {
  if (!color) return null;
  const trimmed = color.trim();
  const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('').map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  const fullMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (fullMatch) {
    const hex = fullMatch[1];
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

function rgbToHex([r, g, b]: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`.toUpperCase();
}

export function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Picks white or dark ink for numerals/icons rendered on a colored pin or badge
 * based on WCAG 2.1 relative luminance contrast.
 */
export function getContrastInk(
  bgHex: string | null | undefined,
  fallback: '#FFFFFF' | '#0E1419' = '#FFFFFF'
): '#FFFFFF' | '#0E1419' {
  const rgb = parseHexRgb(bgHex);
  if (!rgb) return fallback;
  const whiteCr = contrastRatio(WHITE_RGB, rgb);
  const darkCr = contrastRatio(DARK_INK_RGB, rgb);
  return darkCr > whiteCr ? '#0E1419' : '#FFFFFF';
}

/**
 * Adjusts a category color hex so icons and text tints stay WCAG-readable
 * against dark surfaces (>=4.5:1) and light surfaces (>=3:1).
 */
export function getReadableCategoryColor(
  hex: string | null | undefined,
  isDark: boolean
): string {
  if (!hex) return 'var(--route-ink)';
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;

  const surface = isDark ? DARK_SURFACE_ELEVATED_RGB : WHITE_RGB;
  const minRatio = isDark ? 4.6 : 3.1;
  if (contrastRatio(rgb, surface) >= minRatio) {
    return hex;
  }

  const target = isDark ? LIGHT_MIX_TARGET_RGB : DARK_MIX_TARGET_RGB;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate: Rgb = [
      rgb[0] * (1 - mid) + target[0] * mid,
      rgb[1] * (1 - mid) + target[1] * mid,
      rgb[2] * (1 - mid) + target[2] * mid,
    ];
    if (contrastRatio(candidate, surface) >= minRatio) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return rgbToHex([
    rgb[0] * (1 - hi) + target[0] * hi,
    rgb[1] * (1 - hi) + target[1] * hi,
    rgb[2] * (1 - hi) + target[2] * hi,
  ]);
}

export function getCategoryIcon(iconName?: string | null): LucideIcon {
  if (!iconName) return MapPin;
  return CATEGORY_ICON_MAP[iconName.toLowerCase()] ?? MapPin;
}

export function getCategoryLabel(category: CategoryDto | undefined, t: TFunction): string {
  if (!category) return t('categories.uncategorized');
  if (category.translationKey) {
    const key = `categories.${category.translationKey.replace(/^cat\./, '')}`;
    const translated = t(key, { defaultValue: '' });
    if (translated) return translated;
  }
  return category.name;
}

export const TRAVEL_MODE_ICON: Record<TravelMode, LucideIcon> = {
  Walk: Footprints,
  Bike: Bike,
  Car: Car,
  Transit: Bus,
  Train: TrainFront,
  Flight: Plane,
  Custom: Route,
};

export function formatDistance(meters: number | null | undefined, unit: DistanceUnit = 'km'): string {
  if (meters == null || Number.isNaN(meters)) return '';
  if (unit === 'mi') {
    const miles = meters / 1609.344;
    return miles < 0.1 ? `${Math.round(meters * 3.28084)} ft` : `${miles.toFixed(1)} mi`;
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return '';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const parts = time.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function formatShortTime(time: string | null | undefined): string {
  if (!time) return '';
  return time.slice(0, 5);
}
