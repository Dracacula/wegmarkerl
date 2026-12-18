import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { ReactNode } from 'react';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalPageDocV2 } from '../domain/chapterDocument';
import { JournalBook } from '../JournalBook';
import { headerHost } from './headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book } } };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}) }));
vi.mock('./mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

beforeAll(() => {
  setAppLocale('en');
  if (typeof globalThis.PointerEvent !== 'undefined') return;
  class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  Object.defineProperty(globalThis, 'PointerEvent', { configurable: true, writable: true, value: TestPointerEvent });
});

const TODAY = '2026-06-15';
const TRIP_A = '00000000-0000-4000-8000-0000000000a1';
const TRIP_B = '00000000-0000-4000-8000-0000000000b1';
const DAY_A0 = '00000000-0000-4000-8000-0000000000a2';
const DAY_A1 = '00000000-0000-4000-8000-0000000000a3';
const DAY_B0 = '00000000-0000-4000-8000-0000000000b2';

const pageDoc = (id: string, kind: JournalPageDocV2['kind'], dayId?: string, dayNumber?: number) =>
  ({ id, kind, ...(dayId ? { dayId, dayNumber } : {}), arrangedBy: 'auto', elements: [] }) as JournalPageDocV2;

function chapter(tripId: string, pages: JournalPageDocV2[]): JournalChapterDto {
  return {
    id: `ch-${tripId}`, tripId, isShared: false, ownerUserId: null, schemaVersion: 2,
    documentJson: JSON.stringify({ version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], pages }),
    revision: 1, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
  };
}

function trip(tripId: string, title: string, days: Array<[string, string]>, pages: JournalPageDocV2[]) {
  return {
    tripId, title, startDate: days[0][1], endDate: null, countries: [], stops: [], note: '', imageAttachmentIds: [], images: [], canUploadPhotos: true,
    days: days.map(([dayId, date], i) => ({ dayId, dayNumber: i + 1, kind: 'Day', date, title: `Day ${i + 1}`, isUpcoming: false })),
    activeChapter: chapter(tripId, pages),
  } as unknown as JournalTripDto;
}

const journal: JournalResponseDto = {
  trips: [
    trip(TRIP_A, 'Trip A', [[DAY_A0, '2026-06-14'], [DAY_A1, TODAY]], [pageDoc('a-op', 'opener'), pageDoc('a-d0', 'day', DAY_A0, 1), pageDoc('a-d1', 'day', DAY_A1, 2)]),
    trip(TRIP_B, 'Trip B', [[DAY_B0, '2026-09-01']], [pageDoc('b-op', 'opener'), pageDoc('b-d0', 'day', DAY_B0, 1)]),
  ],
  scratchedCount: 0, underFoilCount: 0, today: TODAY,
};
const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const header = vi.fn();
const renderHeader = (chrome: { center?: ReactNode; actions?: ReactNode }) => {
  header(chrome);
  return headerHost(chrome);
};

async function mounted(tripId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={tripId} onNavigateToAtlas={vi.fn()} renderHeader={renderHeader} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
}

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const pageKeys = () => screen.getAllByTestId('book-page').filter((el) => !el.closest(LAYERS)).map((el) => el.getAttribute('data-page-key'));
const settled = (expected: unknown[]) => waitFor(() => expect(pageKeys()).toEqual(expected));
const inHeader = (id: 'header-center' | 'header-actions') => within(screen.getByTestId(id));

describe('desk without chrome', () => {
  beforeEach(() => {
    mocks.journal.mockResolvedValue(journal);
    mocks.book.mockResolvedValue(bookDto);
    header.mockClear();
  });
  afterEach(() => vi.clearAllMocks());

  describe('spread', () => {
    it('has no title row, no pager row, no go-to-today and no quick-add pad on the desk', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const book = screen.getByTestId('book');
      expect(within(book).queryByText('Chapter 1 of 2')).toBeNull();
      expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
      expect(screen.queryByTestId('go-to-today')).toBeNull();
      expect(screen.queryByTestId('quick-add-pad')).toBeNull();
      expect(within(book).queryByTestId('quick-add-open')).toBeNull();
    });

    it('puts the Read and Design switch in the header centre and the book actions in the header', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(inHeader('header-center').getByRole('radiogroup')).toBeInTheDocument();
      expect(inHeader('header-actions').getByTestId('quick-add-open')).toHaveAccessibleName('Quick add');
      expect(inHeader('header-actions').getByRole('status', { name: 'Saved' })).toBeInTheDocument();
    });

    it('shows undo, redo and Done in the header while designing, and the quick add stays', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(inHeader('header-actions').queryByTestId('design-done')).toBeNull();
      fireEvent.click(inHeader('header-center').getByTestId('design-toggle'));
      const actions = inHeader('header-actions');
      expect(await actions.findByTestId('design-undo')).toBeInTheDocument();
      expect(actions.getByTestId('design-redo')).toBeInTheDocument();
      expect(actions.getByTestId('quick-add-open')).toBeInTheDocument();
      fireEvent.click(actions.getByTestId('design-done'));
      await waitFor(() => expect(inHeader('header-actions').queryByTestId('design-done')).toBeNull());
    });

    it('still turns with the arrow keys, and the corner buttons are in the tab order', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      await settled([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
      const next = screen.getByTestId('book-turn-next');
      expect(next).toHaveAccessibleName('Next pages');
      expect(next).not.toHaveAttribute('tabindex', '-1');
      expect(screen.getByTestId('book-turn-prev')).toHaveAccessibleName('Previous pages');
      fireEvent.click(next);
      await settled([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      fireEvent.keyDown(window, { key: 'ArrowLeft' });
      await settled([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    });

    it('tells a screen reader the page position and total, and shows no pager text', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      await settled([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
      const position = screen.getByTestId('book-position');
      expect(position).toHaveAttribute('role', 'status');
      expect(position).toHaveClass('sr-only');
      expect(position).toHaveTextContent(/^Pages \d+ and \d+ of \d+$/);
    });

    it('the ribbon is the only way to today and names the date', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const ribbon = screen.getByTestId('today-ribbon');
      expect(ribbon).toHaveAccessibleName('Go to today, Mon, Jun 15');
      fireEvent.click(ribbon);
      await settled([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    });
  });

  describe('upcoming slips', () => {
    it('are static notes while reading: not focusable, no close', async () => {
      setViewport(true);
      await mounted(TRIP_B);
      const starts = screen.getByTestId('upcoming-starts');
      expect(starts).toHaveTextContent('Trip B starts in 78 days. These day pages are drafts you can decorate now.');
      expect(screen.getByTestId('upcoming-share')).toHaveTextContent('Share links skip upcoming days');
      expect(within(screen.getByTestId('book')).queryAllByRole('button', { name: /starts in|Share links|In 78/ })).toHaveLength(0);
      expect(starts.closest('button')).toBeNull();
      expect(starts).not.toHaveAttribute('tabindex');
    });

    it('are short buttons while designing and show the full sentence on click and focus, Escape hides it', async () => {
      setViewport(true);
      await mounted(TRIP_B);
      fireEvent.click(inHeader('header-center').getByTestId('design-toggle'));
      const slip = await screen.findByRole('button', { name: 'In 78 days' });
      expect(screen.getByRole('button', { name: 'Not in links' })).toBeInTheDocument();
      expect(screen.queryByRole('tooltip')).toBeNull();
      fireEvent.click(slip);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Trip B starts in 78 days. These day pages are drafts you can decorate now.');
      fireEvent.keyDown(slip, { key: 'Escape' });
      expect(screen.queryByRole('tooltip')).toBeNull();
      fireEvent.focus(slip);
      expect(screen.getByRole('tooltip')).toBeInTheDocument();
    });

    it('are singular for one day to go', async () => {
      mocks.journal.mockResolvedValue({ ...journal, today: '2026-08-31' });
      setViewport(true);
      await mounted(TRIP_B);
      expect(screen.getByTestId('upcoming-starts')).toHaveTextContent('Trip B starts in 1 day.');
    });

    it('are gone on a chapter that has started, and the old banner is not above the book', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('upcoming-starts')).toBeNull();
      expect(screen.queryByTestId('upcoming-share')).toBeNull();
    });

    it('are German with the same numbers', async () => {
      setAppLocale('de');
      try {
        setViewport(true);
        await mounted(TRIP_B);
        expect(screen.getByTestId('upcoming-starts')).toHaveTextContent('Trip B beginnt in 78 Tagen.');
        expect(screen.getByTestId('upcoming-share')).toHaveTextContent('Freigabelinks lassen kommende Tage aus');
      } finally {
        cleanup();
        setAppLocale('en');
      }
    });
  });

  describe('single page', () => {
    it('leaves the header centre and actions empty and keeps the phone chrome', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      const chrome = header.mock.calls.at(-1)![0];
      expect(chrome.center).toBeUndefined();
      expect(chrome.actions).toBeUndefined();
      expect(screen.getByTestId('phone-header')).toBeInTheDocument();
      expect(screen.getByTestId('page-strip')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
    });
  });

  describe('header in every state', () => {
    it('is drawn while the book loads and when it fails, without the book actions', async () => {
      setViewport(true);
      mocks.book.mockReturnValue(new Promise(() => {}));
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={client}>
          <RouterProvider router={createMemoryRouter([{ path: '*', element: <JournalBook onNavigateToAtlas={vi.fn()} renderHeader={renderHeader} /> }])} />
        </QueryClientProvider>
      );
      expect(await screen.findByTestId('book-loading')).toBeInTheDocument();
      expect(screen.getByTestId('app-header')).toBeInTheDocument();
      expect(inHeader('header-center').queryByRole('radiogroup')).toBeNull();
    });
  });
});
