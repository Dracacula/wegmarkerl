import { describe, expect, it } from 'vitest';
import de from '@/i18n/de.json';
import en from '@/i18n/en.json';
import { WEATHER_CONDITION_OPTIONS } from './elementStyles';

describe('weather condition names', () => {
  it.each([
    ['en', en],
    ['de', de],
  ])('names every selectable condition in %s', (_lang, locale) => {
    expect(Object.keys(locale.book.elements.widgets.weatherConditions).sort()).toEqual(
      WEATHER_CONDITION_OPTIONS.map((option) => option.id).sort(),
    );
  });
});
