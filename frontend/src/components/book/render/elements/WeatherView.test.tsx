import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import type { WeatherElement } from '../../domain/chapterDocument';
import { WeatherView } from './WeatherView';

const trip = { tripId: 't', title: 'T', startDate: '2026-06-10', days: [], countries: [] } as unknown as JournalTripDto;
const weather = (dateLabel: string) =>
  ({ id: 'w1', type: 'weather', condition: 'sunny', tempHighC: 24, tempLowC: 15, locationLabel: 'Sintra', dateLabel, x: 0, y: 0, w: 30, h: 10, rotation: 0, zIndex: 1 }) as WeatherElement;
const show = (dateLabel: string) => render(<WeatherView element={weather(dateLabel)} trip={trip} today="2026-06-15" mode="read" />);

describe('WeatherView date', () => {
  afterEach(() => setAppLocale('en'));

  it('shows an ISO day in the app language, not as the raw string', () => {
    setAppLocale('en');
    show('2026-06-14');
    expect(screen.getByTestId('book-weather-w1')).toHaveTextContent('Sintra · Jun 14');
    expect(screen.getByTestId('book-weather-w1')).not.toHaveTextContent('2026-06-14');
  });

  it('follows the German locale', () => {
    setAppLocale('de');
    show('2026-06-14');
    expect(screen.getByTestId('book-weather-w1')).toHaveTextContent('Sintra · 14. Juni');
  });

  it('keeps a hand-written label as typed', () => {
    show('Friday morning');
    expect(screen.getByTestId('book-weather-w1')).toHaveTextContent('Sintra · Friday morning');
  });
});
