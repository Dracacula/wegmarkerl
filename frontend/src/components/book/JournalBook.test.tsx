import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from './domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from './domain/chapterDocument';
import { JournalBook } from './JournalBook';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({
  loadCountriesData: () => new Promise(() => {}),
}));
vi.mock('./render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const TODAY = '2026-06-15';
const TRIP_A = '00000000-0000-4000-8000-0000000000a1';
const TRIP_B = '00000000-0000-4000-8000-0000000000b1';
const DAY_A0 = '00000000-0000-4000-8000-0000000000a2';
const DAY_A1 = '00000000-0000-4000-8000-0000000000a3';
const DAY_B0 = '00000000-0000-4000-8000-0000000000b2';

const photo = {
  id: 'photo-1',
  type: 'photo',
  attachmentId: 'att-1',
  frame: 'clean',
  x: 10,
  y: 30,
  w: 60,
  h: 40,
  rotation: 0,
  zIndex: 1,
} as JournalElement;

function page(id: string, kind: JournalPageDocV2['kind'], dayId?: string, elements: JournalElement[] = []) {
  return { id, kind, ...(dayId ? { dayId, dayNumber: 1 } : {}), arrangedBy: 'auto', elements } as JournalPageDocV2;
}

function chapterDto(tripId: string, pages: JournalPageDocV2[]): JournalChapterDto {
  return {
    id: `ch-${tripId}`,
    tripId,
    isShared: false,
    ownerUserId: null,
    schemaVersion: 2,
    documentJson: JSON.stringify({ version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], pages }),
    revision: 1,
    canEdit: true,
    updatedByUserId: null,
    updatedByDisplayName: null,
    createdAt: '',
    updatedAt: '',
  };
}

function tripDto(tripId: string, title: string, days: Array<[string, string]>, pages: JournalPageDocV2[]) {
  return {
    tripId,
    title,
    startDate: days[0][1],
    endDate: null,
    countries: [],
    stops: [],
    note: '',
    imageAttachmentIds: [],
    images: [],
    canUploadPhotos: true,
    days: days.map(([dayId, date], i) => ({
      dayId,
      dayNumber: i + 1,
      kind: 'Day',
      date,
      title: `Day ${i + 1}`,
      isUpcoming: false,
    })),
    activeChapter: chapterDto(tripId, pages),
  } as unknown as JournalTripDto;
}

function journalResponse(): JournalResponseDto {
  return {
    trips: [
      tripDto(
        TRIP_A,
        'Trip A',
        [
          [DAY_A0, '2026-06-14'],
          [DAY_A1, TODAY],
        ],
        [page('a-op', 'opener'), page('a-d0', 'day', DAY_A0, [photo]), page('a-d1', 'day', DAY_A1)]
      ),
      tripDto(TRIP_B, 'Trip B', [[DAY_B0, '2026-09-01']], [page('b-op', 'opener'), page('b-d0', 'day', DAY_B0)]),
    ],
    scratchedCount: 0,
    underFoilCount: 0,
    today: TODAY,
  };
}

const bookDto: JournalBookDto = {
  documentJson: JSON.stringify(defaultBookDocument()),
  revision: 1,
  updatedAt: null,
};

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function mount(initialTripId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '*', element: <JournalBook initialTripId={initialTripId} onNavigateToAtlas={vi.fn()} /> },
  ]);
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const pageKeys = () => screen.getAllByTestId('book-page').map((el) => el.getAttribute('data-page-key'));

async function mounted(initialTripId?: string) {
  const view = mount(initialTripId);
  await screen.findByTestId('book');
  return view;
}

describe('JournalBook', () => {
  beforeAll(() => setAppLocale('en'));
  beforeEach(() => {
    mocks.journal.mockResolvedValue(journalResponse());
    mocks.book.mockResolvedValue(bookDto);
  });
  afterEach(() => vi.clearAllMocks());

  it('desktop shows two book-page elements, phone shows one', async () => {
    setViewport(true);
    const desktop = await mounted(TRIP_A);
    expect(screen.getAllByTestId('book-page')).toHaveLength(2);
    desktop.unmount();

    setViewport(false);
    await mounted(TRIP_A);
    expect(screen.getAllByTestId('book-page')).toHaveLength(1);
  });

  it('ArrowRight advances one spread on desktop and one page on phone', async () => {
    setViewport(true);
    const desktop = await mounted(TRIP_A);
    expect(pageKeys()).toEqual([`padding-${TRIP_A}`, `${TRIP_A}:a-op`]);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(pageKeys()).toEqual([`${TRIP_A}:a-d0`, `${TRIP_A}:a-d1`]);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(pageKeys()).toEqual([`padding-${TRIP_A}`, `${TRIP_A}:a-op`]);
    desktop.unmount();

    setViewport(false);
    await mounted(TRIP_A);
    expect(pageKeys()).toEqual([`${TRIP_A}:a-op`]);
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(pageKeys()).toEqual([`${TRIP_A}:a-d0`]);
    fireEvent.keyDown(window, { key: 'PageUp' });
    expect(pageKeys()).toEqual([`${TRIP_A}:a-op`]);
  });

  it('chapter tab jumps to that chapter opener', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    const tab = screen.getAllByTestId('chapter-tab').find((el) => el.textContent?.includes('Trip B'));
    expect(tab).toBeDefined();
    fireEvent.click(tab!);
    expect(pageKeys()).toContain(`${TRIP_B}:b-op`);
    expect(tab).toHaveAttribute('aria-current', 'true');
  });

  it('photo click opens lightbox, Escape closes it and returns focus', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const trigger = within(screen.getByTestId('book')).getByRole('button', { name: 'Open photo' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', expect.stringContaining('att-1'));
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it('renders no instruction text', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    const book = screen.getByTestId('book');
    const instruction = /drag|tap to|click to|swipe/i;
    const texts = [book.textContent ?? ''];
    for (const el of book.querySelectorAll('[aria-label],[title]')) {
      texts.push(el.getAttribute('aria-label') ?? '', el.getAttribute('title') ?? '');
    }
    for (const text of texts) expect(text).not.toMatch(instruction);
    expect(screen.getByTestId('book-edge-next')).toHaveAccessibleName('Next pages');
  });

  it('shows a loading state and no pages until both documents have loaded', async () => {
    setViewport(true);
    mocks.book.mockReturnValue(new Promise(() => {}));
    mount(TRIP_A);
    expect(await screen.findByTestId('book-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('book-page')).toBeNull();
  });

  it('the today ribbon opens the page of the server date', async () => {
    setViewport(false);
    await mounted();
    fireEvent.click(screen.getByTestId('today-ribbon'));
    expect(pageKeys()).toEqual([`${TRIP_A}:a-d1`]);
  });
});
