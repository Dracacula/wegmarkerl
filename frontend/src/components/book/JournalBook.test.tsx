import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Profiler } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from './domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from './domain/chapterDocument';
import { RIBBON } from './config/shell';
import { JournalBook } from './JournalBook';
import { headerHost } from './render/headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({
  loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null,
}));
vi.mock('./render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

// jsdom has no PointerEvent; this one carries the coordinates and pointerId through.
beforeAll(() => {
  if (typeof globalThis.PointerEvent !== 'undefined') return;
  class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? 'mouse';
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

function setViewport(desktop: boolean, reducedMotion = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : query.includes('prefers-reduced-motion') && reducedMotion,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function mount(initialTripId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '*', element: <JournalBook initialTripId={initialTripId} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> },
  ]);
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const LAYERS = '[data-testid="book-parked"], [data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const pageKeys = () =>
  screen
    .getAllByTestId('book-page')
    .filter((el) => !el.closest(LAYERS))
    .map((el) => el.getAttribute('data-page-key'));
const settled = (keys: () => unknown[], expected: unknown[]) => waitFor(() => expect(keys()).toEqual(expected));

async function mounted(initialTripId?: string) {
  const view = mount(initialTripId);
  await screen.findByTestId('book');
  return view;
}

/** A turn is ignored while one still runs, so each step waits for its own landing. */
async function turnToPage(keys: string[]) {
  await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  await settled(pageKeys, keys);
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
    await settled(pageKeys, [`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await settled(pageKeys, [`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await settled(pageKeys, [`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    desktop.unmount();

    setViewport(false);
    await mounted(TRIP_A);
    await settled(pageKeys, [`${TRIP_A}:a-op`]);
    fireEvent.keyDown(window, { key: 'PageDown' });
    await settled(pageKeys, [`${TRIP_A}:a-d0`]);
    fireEvent.keyDown(window, { key: 'PageUp' });
    await settled(pageKeys, [`${TRIP_A}:a-op`]);
  });

  it('chapter tab jumps to that chapter opener', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    const tab = screen.getAllByTestId('chapter-tab').find((el) => el.textContent?.includes('Trip B'));
    expect(tab).toBeDefined();
    fireEvent.click(tab!);
    await waitFor(() => expect(pageKeys()).toContain(`${TRIP_B}:b-op`));
    expect(tab).toHaveAttribute('aria-current', 'true');
  });

  it('on a phone the chapter tabs fold to flags, and a tap on them lists the chapters by name', async () => {
    setViewport(false);
    await mounted(TRIP_A);
    expect(screen.queryAllByTestId('chapter-tab')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('chapter-flags'));
    const names = (await screen.findAllByTestId('phone-chapter')).map((el) => el.textContent);
    expect(names).toEqual(['Contents', 'Trip A', 'Trip B']);
  });

  it('on the desktop there is no flag strip, the tabs carry the chapter colours', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    expect(screen.queryByTestId('chapter-flags')).toBeNull();
    const [a, b] = screen.getAllByTestId('chapter-tab');
    expect(a.style.background).toContain('--book-tab-forest');
    expect(b.style.background).toContain('--book-tab-navy');
  });

  it('photo click opens lightbox, Escape closes it and returns focus', async () => {
    setViewport(true);
    await mounted(TRIP_A);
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

  it('declares the app language on the book so the browser hyphenates German compounds', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    expect(screen.getByTestId('book')).toHaveAttribute('lang', 'en');
    expect(screen.getByTestId('book').className).toContain('hyphens-auto');
    for (const field of ['input', 'textarea', '[contenteditable]']) {
      expect(screen.getByTestId('book').className).toContain(`[&_${field}]:hyphens-manual`);
    }
    setAppLocale('de');
    try {
      await waitFor(() => expect(screen.getByTestId('book')).toHaveAttribute('lang', 'de'));
    } finally {
      setAppLocale('en');
    }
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
    expect(screen.getByTestId('book-turn-next')).toHaveAccessibleName('Next pages');
    expect(screen.queryByTestId('book-edge-next')).toBeNull();
    expect(screen.queryByTestId('book-edge-prev')).toBeNull();
  });

  it('shows a loading state and no pages until both documents have loaded', async () => {
    setViewport(true);
    mocks.book.mockReturnValue(new Promise(() => {}));
    mount(TRIP_A);
    expect(await screen.findByTestId('book-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('book-page')).toBeNull();
  });

  it('on a phone the today ribbon opens today, also from the closed book', async () => {
    setViewport(false);
    await mounted();
    fireEvent.click(await screen.findByTestId('today-ribbon'));
    await settled(pageKeys, [`${TRIP_A}:a-d1`]);
    await waitFor(() => expect(screen.queryByTestId('today-ribbon')).toBeNull());
  });

  describe('the ribbon while designing', () => {
    const stripLeft = () => parseFloat(screen.getByTestId('today-ribbon-band').style.left);
    const selected = () => screen.queryByTestId('ribbon-frame') !== null;
    const select = () => fireEvent.click(screen.getByTestId('today-ribbon'));

    async function designing() {
      setViewport(true);
      const journal = journalResponse();
      const chapter = journal.trips[0].activeChapter!;
      const doc = JSON.parse(chapter.documentJson) as { pages: JournalPageDocV2[] };
      doc.pages[2].elements = [{ ...photo, id: 'photo-today' }];
      chapter.documentJson = JSON.stringify(doc);
      mocks.journal.mockResolvedValue(journal);
      await mounted(TRIP_A);
      await settled(pageKeys, [`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
      await turnToPage([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      fireEvent.click(await screen.findByTestId('design-toggle'));
      await waitFor(() => expect(screen.getByTestId('book')).toHaveAttribute('data-design', 'true'));
    }

    it('is selected by a press, nudged by the arrow keys without turning, and let go by Escape or a press elsewhere', async () => {
      await designing();
      const pages = pageKeys();
      select();
      expect(selected()).toBe(true);
      const start = stripLeft();
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(stripLeft()).toBeCloseTo(start + RIBBON.nudgePx, 1);
      expect(pageKeys()).toEqual(pages);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(selected()).toBe(false);
      select();
      fireEvent.pointerDown(screen.getByTestId('book'), { pointerId: 9, button: 0 });
      expect(selected()).toBe(false);
    });

    it('takes a colour from its toolbox tab and keeps its place', async () => {
      await designing();
      select();
      const start = stripLeft();
      fireEvent.click(await screen.findByTestId('marker-colour-navy'));
      expect(document.querySelector('[data-testid="today-ribbon-band"] [data-ribbon-colour="navy"]')).not.toBeNull();
      expect(stripLeft()).toBe(start);
      expect(selected()).toBe(true);
      const asCover = screen.getByRole('button', { name: 'As the cover' });
      expect(asCover).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(asCover);
      expect(asCover).toHaveAttribute('aria-pressed', 'true');
      expect(document.querySelector('[data-testid="today-ribbon-band"] [data-ribbon-colour] > span')!.getAttribute('style')).toContain('var(--book-ribbon)');
    });

    it('gives its selection up to an element and takes it from one', async () => {
      await designing();
      const element = () => document.querySelector<HTMLElement>('[data-element-id="photo-today"]')!;
      const tap = () => {
        fireEvent.pointerDown(element(), { pointerId: 4, button: 0, clientX: 10, clientY: 10 });
        fireEvent.pointerUp(element(), { pointerId: 4, button: 0, clientX: 10, clientY: 10 });
      };
      tap();
      await waitFor(() => expect(element()).toHaveAttribute('data-selected', 'true'));
      select();
      expect(selected()).toBe(true);
      expect(element()).not.toHaveAttribute('data-selected');
      tap();
      await waitFor(() => expect(element()).toHaveAttribute('data-selected', 'true'));
      expect(selected()).toBe(false);
    });
  });

  it('the turning page keeps the chapter edge band', async () => {
    setViewport(true);
    await mounted();
    fireEvent.click(screen.getAllByTestId('contents-tab')[0]);
    await settled(pageKeys, ['inside-cover', 'contents-0']);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const turn = await screen.findByTestId('book-turn');
    expect(within(turn).getAllByTestId('chapter-edge-band').length).toBeGreaterThan(0);
  });

  it('page items are stacked inside their own page', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    const element = await waitFor(() => document.querySelector<HTMLElement>('[data-element-id="photo-1"]')!);
    expect(element.closest('.isolate')).not.toBeNull();
  });

  it('a swipe that starts on the phone ribbon turns the page', async () => {
    setViewport(false);
    await mounted(TRIP_A);
    await settled(pageKeys, [`${TRIP_A}:a-op`]);
    await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
    const ribbon = screen.getByTestId('today-ribbon');
    const book = screen.getByTestId('book');
    const before = pageKeys();
    fireEvent.pointerDown(ribbon, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 700, button: 0 });
    fireEvent.pointerMove(book, { pointerId: 3, clientX: 100, clientY: 700 });
    expect(await screen.findByTestId('book-turn')).toBeInTheDocument();
    fireEvent.pointerUp(book, { pointerId: 3 });
    await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
    expect(before).toEqual([`${TRIP_A}:a-op`]);
    expect(pageKeys()).toEqual([`${TRIP_A}:a-d0`]);
  });

  it('a contents row turns to its chapter and the contents list the chapters of the book', async () => {
    setViewport(true);
    await mounted(TRIP_A);
    fireEvent.click(screen.getAllByTestId('contents-tab')[0]);
    await settled(pageKeys, ['inside-cover', 'contents-0']);
    expect(screen.getAllByTestId('contents-row')).toHaveLength(2);
    fireEvent.click(within(screen.getAllByTestId('contents-row')[1]).getByRole('button'));
    await settled(pageKeys, [`${TRIP_B}:b-op`, `${TRIP_B}:b-d0`]);
  });

  it('the closed cover shows the default title and the inside cover shows the bookplate', async () => {
    setViewport(true);
    await mounted();
    expect(screen.getByTestId('book-cover-title')).toHaveTextContent('My journal');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
    expect(screen.getByTestId('book-bookplate')).toBeInTheDocument();
  });

  describe('page turn', () => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const paper = () => screen.getAllByTestId('book-page').find((el) => !el.closest(LAYERS))!;
    const drag = (target: Element, from: number, to: number, steps: number) => {
      fireEvent.pointerDown(target, { pointerId: 1, pointerType: 'touch', clientX: from, clientY: 300, button: 0 });
      const xs: number[] = [];
      for (let i = 1; i <= steps; i += 1) xs.push(from + ((to - from) * i) / steps);
      return xs;
    };

    it('a key turn peels with the next page on the back face, then settles on the new spread', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      const back = screen.getByTestId('turn-back');
      expect(within(back).getByTestId('book-page')).toHaveAttribute('data-page-key', `${TRIP_A}:a-d1`);
      expect(getComputedStyle(back).backgroundColor).not.toBe('');
      await settled(pageKeys, [`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      expect(screen.queryByTestId('book-turn')).toBeNull();
    });

    it('on a phone the back face is plain paper', async () => {
      setViewport(false);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'PageDown' });
      expect(within(screen.getByTestId('turn-back')).queryByTestId('book-page')).toBeNull();
      await settled(pageKeys, [`${TRIP_A}:a-d0`]);
    });

    it('prefers-reduced-motion cross-fades instead of peeling', async () => {
      setViewport(true, true);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.queryByTestId('book-turn')).toBeNull();
      expect(pageKeys()).toEqual([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      expect(screen.getByTestId('book-fade')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByTestId('book-fade')).toBeNull());
    });

    it('the closed cover opens as a board, not as a peel', async () => {
      setViewport(true);
      await mounted();
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.getByTestId('book-board')).toBeInTheDocument();
      expect(screen.queryByTestId('book-turn')).toBeNull();
      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
    });

    it('the frame slides with the cover board: closed offset at the start, rest at the end, and back when closing', async () => {
      setViewport(true);
      await mounted();
      const frame = () => screen.getByTestId('book-frame');
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(frame().style.transform).toBe('translateX(-246.00px)');
      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
      expect(frame().style.transform).toBe('');
      fireEvent.keyDown(window, { key: 'ArrowLeft' });
      expect(frame().style.transform).toBe('translateX(0.00px)');
      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
      expect(frame().style.transform).toBe('');
    });

    it('the left half is empty desk while the cover board swings, in both directions', async () => {
      setViewport(true);
      await mounted();
      expect(screen.queryByTestId('book-leaf-left')).toBeNull();

      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.getByTestId('book-board')).toBeInTheDocument();
      expect(screen.queryByTestId('book-leaf-left')).toBeNull();
      expect(screen.getByTestId('book-left-void')).toBeInTheDocument();
      expect(screen.getByTestId('book-case')).toHaveAttribute('data-half', 'right');
      const shown = screen.getAllByTestId('book-page').filter((el) => !el.closest('[data-testid="book-board"]'));
      expect(shown.map((el) => el.getAttribute('data-page-kind'))).toEqual(['contents']);

      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
      expect(within(screen.getByTestId('book-leaf-left')).getByTestId('book-bookplate')).toBeInTheDocument();
      expect(screen.getByTestId('book-case')).not.toHaveAttribute('data-half');

      fireEvent.keyDown(window, { key: 'ArrowLeft' });
      expect(screen.getByTestId('book-board')).toHaveAttribute('data-board-dir', 'close');
      expect(screen.queryByTestId('book-leaf-left')).toBeNull();
      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
      expect(screen.queryByTestId('book-leaf-left')).toBeNull();
    });

    it('the inner face of the swinging board is the endpaper the reader sees once it has landed', async () => {
      setViewport(true);
      await mounted();
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(within(screen.getByTestId('book-board')).getByTestId('book-bookplate')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByTestId('book-board')).toBeNull());
    });

    it('a later press still starts a turn after an orphaned press', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const book = screen.getByTestId('book');
      fireEvent.pointerDown(paper(), { pointerId: 1, pointerType: 'touch', clientX: 400, clientY: 300, button: 0 });
      fireEvent.pointerDown(paper(), { pointerId: 2, pointerType: 'touch', clientX: 400, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId: 2, clientX: 300, clientY: 300 });
      expect(await screen.findByTestId('book-turn')).toBeInTheDocument();
      fireEvent.pointerCancel(book, { pointerId: 2 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
    });

    it('builds the pages beside the open one ahead of time and turns to that very page', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const key = `${TRIP_A}:a-d1`;
      const parked = await waitFor(() => {
        const page = within(screen.getByTestId('book-parked')).getAllByTestId('book-page').find((el) => el.dataset.pageKey === key);
        expect(page).toBeDefined();
        return page!;
      });
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(screen.getAllByTestId('book-page').filter((el) => !el.closest(LAYERS))[0]).toBe(parked);
    });

    it('a second step during a turn lands the running one and turns on from there', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.getAllByTestId('book-turn')).toHaveLength(1);
      expect(pageKeys()).toEqual([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(pageKeys()[0]).toContain(TRIP_B);
    });

    it('a step back during a turn ends on the page it started from', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      fireEvent.keyDown(window, { key: 'ArrowLeft' });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(pageKeys()).toEqual([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    });

    it('a held arrow key turns one page at a time', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      fireEvent.keyDown(window, { key: 'ArrowRight', repeat: true });
      await settled(pageKeys, [`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
      expect(screen.queryByTestId('book-turn')).toBeNull();
    });

    it('a new swipe takes over while the last page is still landing, a second finger on a held page does not', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const book = screen.getByTestId('book');
      const swipe = (id: number, up: boolean) => {
        fireEvent.pointerDown(paper(), { pointerId: id, pointerType: 'touch', clientX: 400, clientY: 300, button: 0 });
        fireEvent.pointerMove(book, { pointerId: id, clientX: 300, clientY: 300 });
        if (up) fireEvent.pointerUp(book, { pointerId: id, clientX: 300, clientY: 300 });
      };
      swipe(1, false);
      await screen.findByTestId('book-turn');
      swipe(2, true);
      expect(pageKeys()).toEqual([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
      fireEvent.pointerCancel(book, { pointerId: 1 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());

      fireEvent.keyDown(window, { key: 'ArrowRight' });
      swipe(3, false);
      await waitFor(() => expect(pageKeys()).toEqual([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]));
      expect(screen.getByTestId('book-turn')).toHaveAttribute('data-turn-driver', 'pointer');
      fireEvent.pointerCancel(book, { pointerId: 3 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(pageKeys()).toEqual([`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    });

    it('a cancelled pointer falls back to the same spread', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const book = screen.getByTestId('book');
      const xs = drag(paper(), 400, -100, 20);
      for (const x of xs) fireEvent.pointerMove(book, { pointerId: 1, clientX: x, clientY: 300 });
      await screen.findByTestId('book-turn');
      await sleep(150);
      fireEvent.pointerCancel(book, { pointerId: 1 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(pageKeys()).toEqual([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    });

    it('unmounting mid-turn cancels the animation frame loop', async () => {
      setViewport(true);
      const view = await mounted(TRIP_A);
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      const cancel = vi.spyOn(window, 'cancelAnimationFrame');
      const request = vi.spyOn(window, 'requestAnimationFrame');
      view.unmount();
      expect(cancel).toHaveBeenCalled();
      const calls = request.mock.calls.length;
      await sleep(100);
      expect(request.mock.calls.length).toBe(calls);
      cancel.mockRestore();
      request.mockRestore();
    });

    it('a drag on empty paper turns without rendering React per pointer move', async () => {
      setViewport(true);
      const commits = vi.fn();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={TRIP_A} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
      render(
        <QueryClientProvider client={client}>
          <Profiler id="book" onRender={commits}>
            <RouterProvider router={router} />
          </Profiler>
        </QueryClientProvider>
      );
      await screen.findByTestId('book');
      await settled(pageKeys, [`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
      const book = screen.getByTestId('book');
      const target = paper();

      const xs = drag(target, 400, -100, 40);
      fireEvent.pointerMove(book, { pointerId: 1, clientX: xs[0], clientY: 300 });
      fireEvent.pointerMove(book, { pointerId: 1, clientX: xs[1], clientY: 300 });
      const layer = await screen.findByTestId('book-turn');
      expect(layer).toHaveAttribute('data-turn-driver', 'pointer');

      const before = commits.mock.calls.length;
      for (const x of xs.slice(2)) fireEvent.pointerMove(book, { pointerId: 1, clientX: x, clientY: 300 });
      expect(commits.mock.calls.length).toBe(before);

      await sleep(150);
      fireEvent.pointerMove(book, { pointerId: 1, clientX: -102, clientY: 300 });
      fireEvent.pointerUp(book, { pointerId: 1, clientX: -102, clientY: 300 });
      await settled(pageKeys, [`${TRIP_A}:a-d1`, `padding-${TRIP_B}`]);
    });

    it('a short, slow drag falls back to the same spread', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const xs = drag(paper(), 400, 380, 4);
      const book = screen.getByTestId('book');
      for (const x of xs) fireEvent.pointerMove(book, { pointerId: 1, clientX: x, clientY: 300 });
      fireEvent.pointerMove(book, { pointerId: 1, clientX: 340, clientY: 300 });
      await screen.findByTestId('book-turn');
      await sleep(150);
      fireEvent.pointerMove(book, { pointerId: 1, clientX: 338, clientY: 300 });
      fireEvent.pointerUp(book, { pointerId: 1, clientX: 340, clientY: 300 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
      expect(pageKeys()).toEqual([`${TRIP_A}:a-op`, `${TRIP_A}:a-d0`]);
    });

    it('when reading, a swipe that starts on a placed element still turns the page', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const element = document.querySelector('[data-element-id]')!;
      const book = screen.getByTestId('book');
      fireEvent.pointerDown(element, { pointerId: 2, pointerType: 'touch', clientX: 400, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId: 2, clientX: 300, clientY: 300 });
      expect(await screen.findByTestId('book-turn')).toBeInTheDocument();
      fireEvent.pointerUp(book, { pointerId: 2 });
      await waitFor(() => expect(screen.queryByTestId('book-turn')).toBeNull());
    });

    it('in design mode a mouse drag on a placed element, and any drag on an opted-out editor, does not turn the page', async () => {
      setViewport(true);
      await mounted(TRIP_A);
      const element = document.querySelector('[data-element-id]')!;
      const elementPaper = element.closest('[data-testid="book-page"]')!;
      elementPaper.setAttribute('data-mode', 'design');
      const book = screen.getByTestId('book');
      fireEvent.pointerDown(element, { pointerId: 2, pointerType: 'mouse', clientX: 400, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId: 2, pointerType: 'mouse', clientX: 300, clientY: 300 });
      fireEvent.pointerMove(book, { pointerId: 2, pointerType: 'mouse', clientX: 100, clientY: 300 });
      expect(screen.queryByTestId('book-turn')).toBeNull();
      fireEvent.pointerUp(book, { pointerId: 2 });

      const fenced = document.createElement('div');
      fenced.dataset.noBookSwipe = 'true';
      elementPaper.appendChild(fenced);
      fireEvent.pointerDown(fenced, { pointerId: 3, pointerType: 'touch', clientX: 400, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId: 3, clientX: 100, clientY: 300 });
      expect(screen.queryByTestId('book-turn')).toBeNull();
    });
  });
});
