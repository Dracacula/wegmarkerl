import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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

describe('StampView foil', () => {
  beforeAll(() => setAppLocale('en'));

  const showStyled = (stampStyle: string | undefined, actions: BookActions | null = null, mode: 'read' | 'share' | 'design' = 'read') =>
    render(
      <BookActionsContext.Provider value={actions}>
        <StampView element={{ ...stamp('IT'), stampStyle } as StampElement} trip={trip} today="2026-06-15" mode={mode} />
      </BookActionsContext.Provider>
    );

  it('draws in the silhouette of the chosen design, the visa box when none is stored', () => {
    showStyled(undefined);
    expect(screen.getByTestId('book-stamp-foil-IT')).toHaveAttribute('data-foil-design', 'visa');
  });

  it.each(['visa', 'round', 'rectangle', 'oval', 'diamond', 'wax-seal'])('follows the %s design', (design) => {
    showStyled(design);
    const foil = screen.getByTestId('book-stamp-foil-IT');
    expect(foil).toHaveAttribute('data-foil-design', design);
    expect(foil).toHaveTextContent('Unlock');
    expect(foil).toHaveTextContent('Open Atlas'.toUpperCase());
  });

  it('is one native button that opens the Atlas on a click (Enter on a button is verified in the ui-check flow)', () => {
    const openCountry = vi.fn();
    showStyled('visa', { openLightbox: vi.fn(), openCountry });
    const button = screen.getByRole('button', { name: /Unlock Italy on the Atlas/ });
    fireEvent.click(button);
    expect(openCountry).toHaveBeenCalledWith('IT');
    expect(button.tagName).toBe('BUTTON');
  });

  it('is inert on a share link: no button, no focus stop', () => {
    showStyled('visa', { openLightbox: vi.fn() }, 'share');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('book-stamp-foil-IT')).not.toHaveAttribute('tabindex');
  });

  it('in design mode a press belongs to the element, not the Atlas', () => {
    showStyled('visa', { openLightbox: vi.fn(), openCountry: vi.fn() }, 'design');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('StampView ink design', () => {
  beforeAll(() => setAppLocale('en'));

  it('a scratched stamp without a stored style is a visa box', () => {
    show(null, 'AT');
    expect(screen.getByTestId('book-stamp-ink-AT')).toHaveAttribute('data-stamp-style', 'visa');
  });

  it('keeps a stored round style', () => {
    render(<StampView element={{ ...stamp('AT'), stampStyle: 'round' } as StampElement} trip={trip} today="2026-06-15" mode="read" />);
    expect(screen.getByTestId('book-stamp-ink-AT')).toHaveAttribute('data-stamp-style', 'round');
  });
});

describe('StampView unlock press', () => {
  beforeAll(() => setAppLocale('en'));

  const tripWith = (state: string) => ({ ...trip, countries: [{ code: 'IT', state }] }) as unknown as JournalTripDto;
  const view = (state: string) => <StampView element={stamp('IT')} trip={tripWith(state)} today="2026-06-15" mode="read" />;

  function spyOnAnimate(reduced: boolean) {
    const animate = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    return animate;
  }

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    vi.unstubAllGlobals();
  });

  it('presses in to 0.97 for 200 ms when the country is unlocked while shown', () => {
    const animate = spyOnAnimate(false);
    const { rerender } = render(view('UnderFoil'));
    expect(animate).not.toHaveBeenCalled();
    rerender(view('Scratched'));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0][0]).toContainEqual(expect.objectContaining({ transform: 'scale(0.97)' }));
    expect(animate.mock.calls[0][1]).toMatchObject({ duration: 200 });
  });

  it('does not move a stamp that was already inked when it appeared', () => {
    const animate = spyOnAnimate(false);
    render(view('Scratched'));
    expect(animate).not.toHaveBeenCalled();
  });

  it('stays still under reduced motion', () => {
    const animate = spyOnAnimate(true);
    const { rerender } = render(view('UnderFoil'));
    rerender(view('Scratched'));
    expect(animate).not.toHaveBeenCalled();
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
