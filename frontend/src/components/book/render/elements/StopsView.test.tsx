import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { PAGE_CHROME } from '../../config/pageChrome';
import type { JournalElement } from '../../domain/chapterDocument';
import { ElementLayer } from '../ElementLayer';

const draw = (count: number) => {
  const stops = Array.from({ length: count }, (_, i) => ({ stopId: `s${i}`, dayId: 'd1', dayNumber: 1, title: `Stop ${i + 1}`, categoryName: null, countryCode: null, latitude: 1, longitude: 1, startTime: null, endTime: null }));
  const trip = { tripId: 't', days: [{ dayId: 'd1', date: '2026-06-14', dayNumber: 1 }], stops, countries: [] } as unknown as JournalTripDto;
  const element = { id: 'st', type: 'stops', scope: 'all', x: 0, y: 0, w: 80, h: 80, rotation: 0, zIndex: 1 } as unknown as JournalElement;
  render(<ElementLayer elements={[element]} trip={trip} today="2026-06-15" mode="read" />);
  return screen.getByTestId('book-stops-st');
};

describe('StopsView with more stops than it lists', () => {
  beforeEach(() => setAppLocale('en'));

  it('says once how many are left', () => {
    expect(draw(PAGE_CHROME.maxStopsListed + 3).querySelector('li:last-child')!.textContent!.trim()).toBe('+3 more');
  });

  it('says it once in German too', async () => {
    await setAppLocale('de');
    expect(draw(PAGE_CHROME.maxStopsListed + 3).querySelector('li:last-child')!.textContent!.trim()).toBe('+3 weitere');
  });

  it('says nothing when all are listed', () => {
    expect(draw(PAGE_CHROME.maxStopsListed).textContent).not.toMatch(/more/);
  });
});
