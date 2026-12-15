import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COLOR_PRESETS,
  contrastRatio,
  formatDistance,
  formatDuration,
  getContrastInk,
  getReadableCategoryColor,
  parseTimeToMinutes,
} from './categories';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

describe('categories & formatting helpers', () => {
  it('formats distances in km and mi', () => {
    expect(formatDistance(450, 'km')).toBe('450 m');
    expect(formatDistance(1100, 'km')).toBe('1.1 km');
    expect(formatDistance(1609.344, 'mi')).toBe('1.0 mi');
    expect(formatDistance(null, 'km')).toBe('');
  });

  it('formats durations in minutes and hours', () => {
    expect(formatDuration(14)).toBe('14 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(95)).toBe('1 h 35 min');
    expect(formatDuration(null)).toBe('');
  });

  it('parses HH:mm time strings to minutes', () => {
    expect(parseTimeToMinutes('09:15')).toBe(555);
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes(null)).toBeNull();
  });

  it('picks high-contrast numeral ink for dark and light pin backgrounds', () => {
    expect(getContrastInk('#1B5E4B')).toBe('#FFFFFF');
    expect(getContrastInk('#3DAE8B')).toBe('#0E1419');
    expect(getContrastInk('#C97A16')).toBe('#0E1419');
    expect(getContrastInk('#F3F5F2')).toBe('#0E1419');
    for (const preset of CATEGORY_COLOR_PRESETS) {
      const ink = getContrastInk(preset);
      expect(contrastRatio(hexToRgb(ink), hexToRgb(preset))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('lifts dark-mode category tints to meet >=4.5:1 contrast on dark surfaces', () => {
    const darkElevated: [number, number, number] = [27, 38, 47];
    for (const preset of CATEGORY_COLOR_PRESETS) {
      const darkTint = getReadableCategoryColor(preset, true);
      expect(contrastRatio(hexToRgb(darkTint), darkElevated)).toBeGreaterThanOrEqual(4.5);
    }
    expect(getReadableCategoryColor(undefined, true)).toBe('var(--route-ink)');
  });
});
