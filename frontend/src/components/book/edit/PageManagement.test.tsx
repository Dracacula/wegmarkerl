import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { FillMode, JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { CHAPTER_LIMITS } from '../config/stage';
import { JournalBook } from '../JournalBook';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), save: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: mocks.save } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}) }));
vi.mock('../render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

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

const TRIP = '00000000-0000-4000-8000-0000000000b1';
const DAY0 = '00000000-0000-4000-8000-0000000000b2';
const DAY1 = '00000000-0000-4000-8000-0000000000b3';
const DAY2 = '00000000-0000-4000-8000-0000000000b4';
const TODAY = '2026-06-15';

const el = (extra: Record<string, unknown>) => ({ rotation: 0, zIndex: 1, ...extra }) as unknown as JournalElement;
const quote = el({ id: 'quote-1', type: 'quote', text: 'Hello', x: 10, y: 30, w: 50, h: 20 });
const sticker = el({ id: 'sticker-1', type: 'sticker', stickerId: 'brass-pin', x: 70, y: 75, w: 10, h: 8, zIndex: 2 });

const page = (id: string, kind: JournalPageDocV2['kind'], extra: Partial<JournalPageDocV2> = {}, elements: JournalElement[] = []) =>
  ({ id, kind, arrangedBy: 'auto', ...extra, elements }) as JournalPageDocV2;

interface Setup {
  fillMode?: FillMode;
  pages?: JournalPageDocV2[];
  removedDayKeys?: string[];
}

const DEFAULT_PAGES = [
  page('op', 'opener'),
  page('d0', 'day', { dayId: DAY0, dayNumber: 1, arrangedBy: 'user' }, [quote, sticker]),
  page('d1', 'day', { dayId: DAY1, dayNumber: 2 }),
];

function journalResponse({ fillMode = 'autopilot', pages = DEFAULT_PAGES, removedDayKeys = [] }: Setup): JournalResponseDto {
  const doc: JournalDocumentV2 = { version: 2, fillMode, generatedDayKeys: [], removedDayKeys, pages };
  const chapter: JournalChapterDto = {
    id: 'ch', tripId: TRIP, isShared: false, ownerUserId: null, schemaVersion: 2, documentJson: JSON.stringify(doc),
    revision: 1, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
  };
  const trip = {
    tripId: TRIP, title: 'Trip A', startDate: '2026-06-14', endDate: null, countries: [], stops: [], note: '', imageAttachmentIds: [], images: [], canUploadPhotos: true,
    days: [
      { dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false },
      { dayId: DAY1, dayNumber: 2, kind: 'Day', date: TODAY, title: 'Harbour', isUpcoming: false },
      { dayId: DAY2, dayNumber: 3, kind: 'Day', date: '2026-06-16', title: 'Hills', isUpcoming: true },
    ],
    activeChapter: chapter,
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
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

async function mounted(setup: Setup = {}, desktop = true) {
  mocks.journal.mockResolvedValue(journalResponse(setup));
  mocks.book.mockResolvedValue(bookDto);
  setViewport(desktop);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={TRIP} onNavigateToAtlas={vi.fn()} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
  await screen.findAllByTestId('book-page');
}

const enterDesign = async () => {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getAllByTestId('book-page')[0]).toHaveAttribute('data-mode', 'design'));
};

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const pageKeys = () => screen.getAllByTestId('book-page').filter((el) => !el.closest(LAYERS)).map((n) => n.getAttribute('data-page-key')!.replace(`${TRIP}:`, ''));
const settled = (expected: unknown[]) => waitFor(() => expect(pageKeys()).toEqual(expected));
const flagOf = (pageId: string) => document.querySelector<HTMLElement>(`[data-testid="page-flag"][data-page-id="${pageId}"]`)!;
const openMenu = async (pageId: string) => {
  const trigger = within(flagOf(pageId)).getByTestId('page-menu');
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return screen.findByRole('menu');
};

afterEach(() => vi.clearAllMocks());

describe('page flags', () => {
  it('the Arranged by you flag shows only on user pages', async () => {
    await mounted();
    expect(screen.queryByTestId('page-flag')).toBeNull();
    await enterDesign();
    expect(within(flagOf('d0')).getByText('Arranged by you')).toBeInTheDocument();
    expect(within(flagOf('op')).queryByText('Arranged by you')).toBeNull();
    expect(flagOf('d0')).toHaveTextContent('Day 1');
    expect(flagOf('d0')).toHaveTextContent('page 3');
  });

  it('an auto page names the chapter fill mode instead', async () => {
    await mounted({ fillMode: 'assist' });
    await enterDesign();
    expect(within(flagOf('op')).getByText('Assist')).toBeInTheDocument();
  });

  it('flags are gone again in read mode', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('design-done'));
    await waitFor(() => expect(screen.queryByTestId('page-flag')).toBeNull());
    expect(screen.queryByTestId('add-page-spine')).toBeNull();
  });
});

describe('deleting a page', () => {
  it('asks for confirmation; cancel keeps the page', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete page 3, Day 1 in Old town?');
    expect(dialog).toHaveTextContent('2 items on the page are deleted with it');
    fireEvent.click(within(dialog).getByTestId('page-delete-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(pageKeys()).toEqual(['op', 'd0']);
  });

  it('confirming removes the page, stays on the book and undo brings it back', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-delete'));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByTestId('page-delete-confirm'));
    await settled(['op', 'd1']);
    fireEvent.click(screen.getByTestId('design-undo'));
    await settled(['op', 'd0']);
  });

  it('the chapter opener has no delete action', async () => {
    await mounted();
    await enterDesign();
    expect(within(flagOf('op')).queryByTestId('page-menu')).toBeNull();
  });
});

describe('adding a page', () => {
  it('the spine plus adds a blank page after the left page and shows it', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId('add-page-blank'));
    await waitFor(() => expect(pageKeys()).toHaveLength(2));
    await waitFor(() => expect(document.querySelectorAll('[data-testid="book-page"][data-page-kind="custom"]').length).toBeGreaterThan(0));
    expect(pageKeys()[0]).toBe('op');
    expect(pageKeys()[1]).not.toBe('d0');
    expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).toHaveAttribute('data-page-key', expect.stringContaining(TRIP));
  });

  it('Pick a layout lists the layouts and applies the chosen one', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId('add-page-layout'));
    fireEvent.click(await screen.findByTestId('add-page-layout-photo-note.v1'));
    await waitFor(() => expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).not.toBeNull());
  });

  it('the fore-edge plus adds a page after the right page and turns to it', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-fore-edge'));
    fireEvent.click(await screen.findByTestId('add-page-blank'));
    await waitFor(() => expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).not.toBeNull());
    expect(pageKeys()).not.toContain('d0');
  });

  it('adding is undone in one step', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId('add-page-blank'));
    await waitFor(() => expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).not.toBeNull());
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).toBeNull());
  });

  it('at the page limit the plus buttons are gone and the last page carries a quiet note', async () => {
    const full = [page('op', 'opener'), ...Array.from({ length: CHAPTER_LIMITS.pages - 1 }, (_, i) => page(`c${i}`, 'custom', { arrangedBy: 'user' }))];
    await mounted({ pages: full }, false);
    await enterDesign();
    expect(screen.queryByTestId('page-limit-note')).toBeNull();
    const strip = within(screen.getByTestId('page-strip')).getAllByTestId('page-strip-item');
    expect(screen.queryByTestId('add-page-strip')).toBeNull();
    fireEvent.click(strip[strip.length - 1]);
    expect(await screen.findByTestId('page-limit-note')).toHaveTextContent('This chapter has reached its page limit.');
  });
});

describe('restoring a day page', () => {
  const removed: Setup = { pages: [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 })], removedDayKeys: [DAY1, DAY2] };

  it('the restore menu lists removed day pages with number and title', async () => {
    await mounted(removed);
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    const first = await screen.findByTestId(`restore-day-${DAY1}`);
    expect(first).toHaveTextContent('Day 2, Harbour');
    expect(screen.getByTestId(`restore-day-${DAY2}`)).toHaveTextContent('Day 3, Hills');
  });

  it('has no restore section when nothing was removed', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    await screen.findByTestId('add-page-blank');
    expect(screen.queryByTestId(`restore-day-${DAY1}`)).toBeNull();
    expect(screen.queryByText('Restore a day page')).toBeNull();
  });

  it('choosing one puts an empty day page back in its place and turns to it', async () => {
    await mounted(removed);
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId(`restore-day-${DAY1}`));
    await waitFor(() => {
      const days = [...document.querySelectorAll('[data-testid="book-page"][data-page-kind="day"]')].map((n) => n.getAttribute('data-page-key'));
      expect(days).toHaveLength(1);
      expect(days[0]).not.toBe(`${TRIP}:d0`);
    });
    expect(within(document.querySelector<HTMLElement>('[data-testid="page-flag"][data-arranged-by="auto"]')!).getByText('Day 2')).toBeInTheDocument();
  });
});

describe('fill mode card', () => {
  it('opens from the opener flag, shows the three modes and applies the choice to the chapter only', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(within(flagOf('op')).getByTestId('fill-mode-chip'));
    const card = await screen.findByTestId('fill-mode-card');
    const radios = within(card).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('data-testid'))).toEqual(['fill-mode-autopilot', 'fill-mode-assist', 'fill-mode-manual']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(card).toHaveTextContent('2 pages you have not arranged yet change with the mode');
    expect(card).toHaveTextContent('1 page you arranged stays as it is');

    fireEvent.click(within(card).getByTestId('fill-mode-manual'));
    await waitFor(() => expect(within(screen.getByTestId('fill-mode-card')).getByTestId('fill-mode-manual')).toHaveAttribute('aria-checked', 'true'));
    expect(within(flagOf('op')).getByText('Manual')).toBeInTheDocument();
    expect(flagOf('d0')).toHaveTextContent('Arranged by you');

    fireEvent.click(within(screen.getByTestId('fill-mode-card')).getByTestId('fill-mode-done'));
    await waitFor(() => expect(screen.queryByTestId('fill-mode-card')).toBeNull());
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(within(flagOf('op')).getByText('Autopilot')).toBeInTheDocument());
  });

  it('arrow keys move the choice along the radios', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(within(flagOf('op')).getByTestId('fill-mode-chip'));
    const autopilot = within(await screen.findByTestId('fill-mode-card')).getByTestId('fill-mode-autopilot');
    fireEvent.keyDown(autopilot, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByTestId('fill-mode-assist')).toHaveAttribute('aria-checked', 'true'));
  });
});
