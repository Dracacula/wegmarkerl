import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { REDUCED_FADE_MS } from '../config/motion';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { JournalBook } from '../JournalBook';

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

const photo = { id: 'photo-1', type: 'photo', attachmentId: 'att-1', frame: 'clean', x: 10, y: 30, w: 60, h: 40, rotation: 0, zIndex: 1 } as JournalElement;

const pageDoc = (id: string, kind: JournalPageDocV2['kind'], dayId?: string, dayNumber?: number, elements: JournalElement[] = []) =>
  ({ id, kind, ...(dayId ? { dayId, dayNumber } : {}), arrangedBy: 'auto', elements }) as JournalPageDocV2;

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

function journal(today = TODAY): JournalResponseDto {
  return {
    trips: [
      trip(TRIP_A, 'Trip A', [[DAY_A0, '2026-06-14'], [DAY_A1, TODAY]], [pageDoc('a-op', 'opener'), pageDoc('a-d0', 'day', DAY_A0, 1, [photo]), pageDoc('a-d1', 'day', DAY_A1, 2)]),
      trip(TRIP_B, 'Trip B', [[DAY_B0, '2026-09-01']], [pageDoc('b-op', 'opener'), pageDoc('b-d0', 'day', DAY_B0, 1)]),
    ],
    scratchedCount: 0, underFoilCount: 0, today,
  };
}

const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function mounted(tripId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={tripId} onNavigateToAtlas={vi.fn()} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
}

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const pageKeys = () => screen.getAllByTestId('book-page').filter((el) => !el.closest(LAYERS)).map((el) => el.getAttribute('data-page-key'));
const afterFade = () => new Promise((resolve) => setTimeout(resolve, REDUCED_FADE_MS + 60));
const settled = (expected: unknown[]) => waitFor(() => expect(pageKeys()).toEqual(expected));

describe('reading chrome', () => {
  beforeEach(() => {
    mocks.journal.mockResolvedValue(journal());
    mocks.book.mockResolvedValue(bookDto);
  });
  afterEach(() => vi.clearAllMocks());

  describe('go to today', () => {
    it('jumps to the page of the server date', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.click(screen.getByTestId('go-to-today'));
      await settled([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    });

    it('lands on the last day page that has begun when no chapter has that day', async () => {
      mocks.journal.mockResolvedValue(journal('2026-07-01'));
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('today-ribbon')).toBeNull();
      fireEvent.click(screen.getByTestId('go-to-today'));
      await settled([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    });

    it('reaches the last chapter once every day is past', async () => {
      mocks.journal.mockResolvedValue(journal('2031-01-01'));
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.click(screen.getByTestId('go-to-today'));
      await settled([`${TRIP_B}:b-op`, `${TRIP_B}:b-d0`]);
    });

    it('is hidden while every day page is still ahead', async () => {
      mocks.journal.mockResolvedValue(journal('2000-01-01'));
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('go-to-today')).toBeNull();
      expect(screen.queryByTestId('today-ribbon')).toBeNull();
    });
  });

  describe('upcoming chapter', () => {
    it('says when the chapter starts and that share links skip its days', async () => {
      setViewport(true);
      await mounted(TRIP_B);
      expect(screen.getByTestId('upcoming-starts')).toHaveTextContent('Trip B starts in 78 days. These day pages are drafts you can decorate now.');
      expect(screen.getByTestId('upcoming-share')).toHaveTextContent('Share links skip upcoming days');
    });

    it('is singular for one day to go', async () => {
      mocks.journal.mockResolvedValue(journal('2026-08-31'));
      setViewport(true);
      await mounted(TRIP_B);
      expect(screen.getByTestId('upcoming-starts')).toHaveTextContent('Trip B starts in 1 day.');
    });

    it('is gone once the chapter has started, and on a chapter that has', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('upcoming-starts')).toBeNull();
      expect(screen.queryByTestId('upcoming-share')).toBeNull();
    });

    it('is German with the same numbers', async () => {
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

  describe('page strip', () => {
    it('marks the current page and outlines upcoming pages; tapping jumps', async () => {
      setViewport(false);
      await mounted(TRIP_B);
      const items = within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item');
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveAttribute('aria-current', 'page');
      expect(items[1]).not.toHaveAttribute('aria-current');
      expect(items[0]).toHaveAttribute('data-upcoming', 'false');
      expect(items[1]).toHaveAttribute('data-upcoming', 'true');
      expect(items[1]).toHaveTextContent('1');

      fireEvent.click(items[1]);
      await settled([`${TRIP_B}:b-d0`]);
      const after = within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item');
      expect(after[1]).toHaveAttribute('aria-current', 'page');
    });

    it('lists the opener, then the pages; a day without a number takes its page number and a custom page names itself', async () => {
      const odd = trip(TRIP_A, 'Trip A', [[DAY_A0, '2026-06-14'], [DAY_A1, TODAY]], [
        pageDoc('a-op', 'opener'),
        pageDoc('a-d0', 'day', DAY_A0, 1),
        pageDoc('a-c', 'custom'),
        { ...pageDoc('a-d1', 'day', DAY_A1), dayNumber: null } as JournalPageDocV2,
      ]);
      odd.days![1].dayNumber = null as unknown as number;
      mocks.journal.mockResolvedValue({ ...journal(), trips: [odd] });
      setViewport(false);
      await mounted(TRIP_A);
      const items = within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item');
      expect(items.map((item) => item.getAttribute('aria-label'))).toEqual(['Chapter opener', 'Day 1', 'Custom page 4', 'Page 5']);
      expect(items[3]).toHaveTextContent('5');
      expect(items.every((item) => (item.textContent ?? '') !== '' || item.querySelector('svg') !== null)).toBe(true);
    });

    it('lists only the pages of the chapter on screen', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      expect(within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item')).toHaveLength(3);
    });

    it('is not drawn on a desktop spread', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('page-strip')).toBeNull();
    });
  });

  describe('phone bar', () => {
    it('Contents jumps to the contents page', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.click(screen.getByTestId('phone-bar-contents'));
      await settled(['contents-0']);
    });

    it('Chapters lists the chapters and opens the one chosen', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.click(screen.getByTestId('phone-bar-chapters'));
      const sheet = await screen.findByRole('dialog');
      expect(within(sheet).getAllByRole('button').map((b) => b.textContent)).toEqual(expect.arrayContaining(['Contents', 'Trip A', 'Trip B']));
      fireEvent.click(within(sheet).getByRole('button', { name: 'Trip B' }));
      await settled([`${TRIP_B}:b-op`]);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('holds the quick add for today, and the desk bar no longer does', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      const bar = screen.getByTestId('phone-bar');
      expect(within(bar).getByTestId('quick-add-open')).toBeInTheDocument();
      expect(screen.getAllByTestId('quick-add-open')).toHaveLength(1);
    });

    it('shows the quick add as a paper button with a brass outline, not a brass-filled one', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      const style = screen.getByTestId('quick-add-open').getAttribute('style') ?? '';
      expect(style).toContain('var(--book-pop)');
      expect(style).not.toContain('var(--book-pin)');
      expect(style).toContain('var(--book-brass)');
    });

    it('is not drawn on desktop', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      expect(screen.queryByTestId('phone-bar')).toBeNull();
    });
  });

  describe('phone header', () => {
    it('names the day and says when it is today', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.click(within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item')[2]);
      await settled([`${TRIP_A}:a-d1`]);
      const header = screen.getByTestId('phone-header');
      expect(within(header).getByText('Trip A')).toBeInTheDocument();
      expect(within(header).getByText('Day 2 of 2, today')).toBeInTheDocument();
      fireEvent.click(within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item')[1]);
      await settled([`${TRIP_A}:a-d0`]);
      expect(within(screen.getByTestId('phone-header')).getByText('Day 1 of 2')).toBeInTheDocument();
    });
  });

  describe('swipes on photos', () => {
    it('a horizontal swipe that starts on a photo turns the page in read mode', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.click(within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item')[1]);
      await settled([`${TRIP_A}:a-d0`]);
      await afterFade();
      const trigger = within(screen.getByTestId('book')).getByRole('button', { name: 'Open photo' });
      const book = screen.getByTestId('book');
      fireEvent.pointerDown(trigger, { pointerId: 4, clientX: 300, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId: 4, clientX: 200, clientY: 300 });
      await settled([`${TRIP_A}:a-d1`]);
      fireEvent.pointerUp(book, { pointerId: 4 });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a tap on a photo still opens it', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.click(within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item')[1]);
      await settled([`${TRIP_A}:a-d0`]);
      await afterFade();
      const trigger = within(screen.getByTestId('book')).getByRole('button', { name: 'Open photo' });
      const book = screen.getByTestId('book');
      fireEvent.pointerDown(trigger, { pointerId: 5, clientX: 300, clientY: 300, button: 0 });
      fireEvent.pointerUp(book, { pointerId: 5 });
      fireEvent.click(trigger);
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(pageKeys()).toEqual([`${TRIP_A}:a-d0`]);
    });
  });
});
