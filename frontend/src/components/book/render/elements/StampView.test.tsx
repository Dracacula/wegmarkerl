import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import type { StampElement } from '../../domain/chapterDocument';
import { BookActionsContext, type BookActions } from '../BookActionsContext';
import { StampView } from './StampView';

const trip = {
  tripId: 'trip-1',
  title: 'Dolomites',
  startDate: '2026-06-10',
  endDate: null,
  countries: [
    { code: 'IT', state: 'UnderFoil' },
    { code: 'AT', state: 'Scratched' },
  ],
} as unknown as JournalTripDto;

const stamp = (countryCode: string | null) =>
  ({ id: `s-${countryCode}`, type: 'stamp', countryCode, x: 10, y: 10, w: 20, h: 20, rotation: 0, zIndex: 1 }) as StampElement;

function show(actions: BookActions | null, countryCode: string | null, mode: 'read' | 'share' = 'read') {
  render(
    <BookActionsContext.Provider value={actions}>
      <StampView element={stamp(countryCode)} trip={trip} today="2026-06-15" mode={mode} />
    </BookActionsContext.Provider>
  );
}

describe('StampView Atlas link', () => {
  beforeAll(() => setAppLocale('en'));

  it('clicking the foil stamp opens its country in the Atlas', () => {
    const openCountry = vi.fn();
    show({ openLightbox: vi.fn(), openCountry }, 'IT');
    fireEvent.click(screen.getByTestId('book-stamp-foil-IT'));
    expect(openCountry).toHaveBeenCalledWith('IT');
  });

  it('a scratched stamp opens its country too', () => {
    const openCountry = vi.fn();
    show({ openLightbox: vi.fn(), openCountry }, 'AT');
    fireEvent.click(within(screen.getByTestId('book-stamp-ink-AT')).getByRole('button'));
    expect(openCountry).toHaveBeenCalledWith('AT');
  });

  it('a share provider without openCountry leaves the foil stamp inert', () => {
    const openLightbox = vi.fn();
    show({ openLightbox }, 'IT', 'share');
    expect(screen.getByTestId('book-stamp-foil-IT')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('StampView on a share link', () => {
  beforeAll(() => setAppLocale('en'));

  it('a stamp without a country code is a blank plate, not the trip countries or a fallback country', () => {
    show({ openLightbox: vi.fn() }, null, 'share');
    expect(screen.getByTestId('book-stamp-blank')).toBeInTheDocument();
    expect(screen.queryByTestId(/book-stamp-(ink|foil)-/)).toBeNull();
  });

  it('a stamp for a country the journal does not list is a blank plate', () => {
    show({ openLightbox: vi.fn() }, 'FR', 'share');
    expect(screen.getByTestId('book-stamp-blank')).toBeInTheDocument();
    expect(screen.queryByTestId('book-stamp-ink-FR')).toBeNull();
  });

  it('a listed country is inked', () => {
    show({ openLightbox: vi.fn() }, 'AT', 'share');
    expect(screen.getByTestId('book-stamp-ink-AT')).toBeInTheDocument();
    expect(screen.queryByTestId('book-stamp-blank')).toBeNull();
  });

  it('the owner view keeps drawing a code-less stamp from the trip countries', () => {
    show(null, null, 'read');
    expect(screen.getByTestId('book-stamp-foil-IT')).toBeInTheDocument();
    expect(screen.getByTestId('book-stamp-ink-AT')).toBeInTheDocument();
  });
});
