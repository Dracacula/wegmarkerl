import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { FillMode, JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { REDUCED_FADE_MS } from '../config/motion';
import { CHAPTER_LIMITS } from '../config/stage';
import { JournalBook } from '../JournalBook';
import { headerHost } from '../render/headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), save: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: mocks.save } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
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
  generatedDayKeys?: string[];
}

const DEFAULT_PAGES = [
  page('op', 'opener'),
  page('d0', 'day', { dayId: DAY0, dayNumber: 1, arrangedBy: 'user' }, [quote, sticker]),
  page('d1', 'day', { dayId: DAY1, dayNumber: 2 }),
];

function journalResponse({ fillMode = 'autopilot', pages = DEFAULT_PAGES, removedDayKeys = [], generatedDayKeys = [] }: Setup): JournalResponseDto {
  const doc: JournalDocumentV2 = { version: 2, fillMode, generatedDayKeys, removedDayKeys, pages };
  const chapter: JournalChapterDto = {
    id: 'ch', tripId: TRIP, isShared: false, ownerUserId: null, schemaVersion: 2, documentJson: JSON.stringify(doc),
    revision: 1, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
  };
  const trip = {
    tripId: TRIP, title: 'Trip A', startDate: '2026-06-14', endDate: null, countries: [], note: '', imageAttachmentIds: [], canUploadPhotos: true,
    stops: [1, 2].map((n) => ({ stopId: `stop-${n}`, dayId: DAY0, dayNumber: 1, title: `Stop ${n}`, countryCode: null, latitude: null, longitude: null })),
    images: [1, 2, 3].map((n) => ({ id: `img-${n}`, label: `Photo ${n}`, ownerType: 'Day', ownerId: DAY0, dayId: DAY0 })),
    days: [
      { dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false },
      { dayId: DAY1, dayNumber: 2, kind: 'Day', date: TODAY, title: 'Harbour', isUpcoming: false },
      { dayId: DAY2, dayNumber: 3, kind: 'Day', date: '2026-06-16', title: 'Hills', isUpcoming: true },
    ],
    activeChapter: chapter,
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
}

const chapterBase = (): JournalChapterDto => JSON.parse(JSON.stringify(journalResponse({}).trips[0].activeChapter));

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
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={TRIP} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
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

const LAYERS = '[data-testid="book-parked"], [data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const pageKeys = () => screen.getAllByTestId('book-page').filter((el) => !el.closest(LAYERS)).map((n) => n.getAttribute('data-page-key')!.replace(`${TRIP}:`, ''));
const settled = (expected: unknown[]) => waitFor(() => expect(pageKeys()).toEqual(expected));
const flagOf = (pageId: string) => document.querySelector<HTMLElement>(`[data-testid="page-flag"][data-page-id="${pageId}"]`)!;
const openMenu = async (pageId: string) => {
  const trigger = within(flagOf(pageId)).getByTestId('page-menu');
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return screen.findByRole('menu');
};

const openPhoneSheet = () => {
  fireEvent.click(screen.getByTestId('page-counter'));
  return within(screen.getByTestId('page-sheet'));
};
const savedDoc = (call: number): JournalDocumentV2 => JSON.parse(mocks.save.mock.calls[call][1].documentJson);
const saved = (count: number) => waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(count), { timeout: 4000 });
const afterFade = () => new Promise((resolve) => setTimeout(resolve, REDUCED_FADE_MS + 60));

beforeEach(() => {
  mocks.save.mockImplementation(async (_tripId: string, body: { documentJson: string; expectedRevision: number }) => ({
    ...chapterBase(),
    documentJson: body.documentJson,
    revision: body.expectedRevision + 1,
  }));
});

afterEach(() => vi.clearAllMocks());

describe('page flags', () => {
  it('the Arranged by you flag shows only on user pages', async () => {
    await mounted();
    expect(screen.queryByTestId('page-flag')).toBeNull();
    await enterDesign();
    expect(within(flagOf('d0')).getByText('Arranged by you')).toBeInTheDocument();
    expect(within(flagOf('op')).queryByText('Arranged by you')).toBeNull();
    expect(flagOf('d0')).toHaveTextContent('Day 1');
    expect(flagOf('d0')).not.toHaveTextContent(/page \d/);
  });

  it('an opener the user arranged says so and still carries the fill mode chip', async () => {
    await mounted({ pages: [page('op', 'opener', { arrangedBy: 'user' }), page('d0', 'day', { dayId: DAY0, dayNumber: 1 })] });
    await enterDesign();
    expect(within(flagOf('op')).getByText('Arranged by you')).toBeInTheDocument();
    expect(within(flagOf('op')).getByTestId('fill-mode-chip')).toBeInTheDocument();
  });

  it('an auto page names the chapter fill mode instead', async () => {
    await mounted({ fillMode: 'assist' });
    await enterDesign();
    expect(within(flagOf('op')).getByText('Assist')).toBeInTheDocument();
  });

  it('flags and plus buttons undo the book scale, so they stay readable and tappable', async () => {
    await mounted();
    await enterDesign();
    const scaled = screen.getByTestId('book-frame').parentElement!;
    expect(scaled.style.getPropertyValue('--book-scale')).not.toBe('');
    expect(flagOf('d0').closest<HTMLElement>('[data-testid^="book-band-"]')!.style.transform).toBe('scale(calc(1 / var(--book-scale, 1)))');
    const spine = screen.getByTestId('add-page-spine');
    expect(spine.style.transform).toContain('scale(calc(1 / var(--book-scale, 1)))');
    expect(spine.style.width).toBe('28px');
    expect(spine.className).toContain('pointer-coarse:[--add-hit:44px]');
  });

  it('flags are gone again in read mode', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('read-toggle'));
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
    expect(dialog).toHaveTextContent('The page and how it is arranged are removed from the book. Share links will no longer show this day.');
    expect(within(dialog).getByTestId('page-delete-removes')).toHaveTextContent('1 quote and 1 sticker are deleted with the page');
    expect(within(dialog).getByTestId('page-delete-stays')).toHaveTextContent('3 photos and 2 stops stay in your trip');
    expect(within(dialog).getByTestId('page-delete-restorable')).toHaveTextContent('You can restore the day page later from the plus button');
    expect(within(dialog).getByTestId('page-delete-cancel')).toHaveTextContent('Keep page');
    expect(within(dialog).getByTestId('page-delete-confirm')).toHaveTextContent('Delete page');
    fireEvent.click(within(dialog).getByTestId('page-delete-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(pageKeys()).toEqual(['op', 'd0']);
  });

  it('a custom page says less: no share note, no restore hint, and nothing the trip keeps', async () => {
    await mounted({ pages: [page('op', 'opener'), page('c0', 'custom', { arrangedBy: 'user' }, [quote])] });
    await enterDesign();
    fireEvent.click(await within(await openMenu('c0')).findByTestId('page-delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete page 3?');
    expect(dialog).not.toHaveTextContent('Share links');
    expect(within(dialog).getByTestId('page-delete-removes')).toHaveTextContent('1 quote is deleted with the page');
    expect(within(dialog).queryByTestId('page-delete-stays')).toBeNull();
    expect(within(dialog).queryByTestId('page-delete-restorable')).toBeNull();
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

  it('saves the day as removed, and saves it as present again after undo', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-delete'));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByTestId('page-delete-confirm'));
    await saved(1);
    expect(savedDoc(0).removedDayKeys).toContain(DAY0);
    expect(savedDoc(0).pages.map((p) => p.id)).toEqual(['op', 'd1']);

    fireEvent.click(screen.getByTestId('design-undo'));
    await saved(2);
    expect(savedDoc(1).removedDayKeys).not.toContain(DAY0);
    expect(savedDoc(1).pages.map((p) => p.id)).toEqual(['op', 'd0', 'd1']);
  });

  it('deleting a page that was just added brings the spread back as it was', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId('add-page-blank'));
    await waitFor(() => expect(document.querySelector('[data-testid="book-page"][data-page-kind="custom"]')).not.toBeNull());
    const custom = document.querySelector<HTMLElement>('[data-testid="book-page"][data-page-kind="custom"]')!.dataset.pageId!;
    fireEvent.click(await within(await openMenu(custom)).findByTestId('page-delete'));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByTestId('page-delete-confirm'));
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
    const rail = openPhoneSheet().getAllByTestId('page-rail-item');
    expect(screen.queryByTestId('add-page-sheet')).toBeNull();
    fireEvent.click(rail[rail.length - 1]);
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

describe('restoring saves and refreshes', () => {
  const removed: Setup = {
    pages: [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 })],
    removedDayKeys: [DAY1, DAY2],
    generatedDayKeys: [DAY0, DAY1, DAY2],
  };

  it('saves the day as back in the book and as not generated, then reads the journal again once', async () => {
    await mounted(removed);
    await enterDesign();
    expect(mocks.journal).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId(`restore-day-${DAY1}`));
    await saved(1);
    const doc = savedDoc(0);
    expect(doc.removedDayKeys).toEqual([DAY2]);
    expect(doc.generatedDayKeys).toEqual([DAY0, DAY2]);
    expect(doc.pages.map((p) => p.dayId ?? p.kind)).toEqual(['opener', DAY0, DAY1]);
    expect(doc.pages[2]).toMatchObject({ arrangedBy: 'auto', elements: [] });
    await waitFor(() => expect(mocks.journal).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mocks.journal).toHaveBeenCalledTimes(2);
  });

  it('undoing the restore saves the day as removed again', async () => {
    await mounted(removed);
    await enterDesign();
    fireEvent.click(screen.getByTestId('add-page-spine'));
    fireEvent.click(await screen.findByTestId(`restore-day-${DAY1}`));
    await saved(1);
    fireEvent.click(screen.getByTestId('design-undo'));
    await saved(2);
    expect(savedDoc(1).removedDayKeys).toEqual([DAY1, DAY2]);
    expect(savedDoc(1).pages.map((p) => p.id)).toEqual(['op', 'd0']);
  });
});

describe('page menu', () => {
  const itemNames = (menu: HTMLElement) => within(menu).getAllByRole('menuitem').map((item) => item.textContent);

  it('lists change layout, arrange again, duplicate, move and delete in that order', async () => {
    await mounted();
    await enterDesign();
    expect(itemNames(await openMenu('d0'))).toEqual(['Change layout', 'Arrange againAutopilot', 'Duplicate page', 'Move earlier', 'Move later', 'Delete page…']);
  });

  it('on the phone the actions live in the page sheet, not in the header or under the book', async () => {
    await mounted({}, false);
    await enterDesign();
    expect(screen.queryByTestId('page-menu')).toBeNull();
    expect(screen.queryByTestId('page-strip')).toBeNull();
    fireEvent.click(openPhoneSheet().getAllByTestId('page-rail-item')[1]);
    await settled(['d0']);
    const sheet = openPhoneSheet();
    expect(sheet.getByTestId('add-page-sheet')).toBeInTheDocument();
    expect(sheet.getByTestId('page-move-earlier')).toBeDisabled();
    expect(sheet.getByTestId('page-move-later')).toBeEnabled();
    expect(sheet.getByTestId('page-duplicate')).toBeInTheDocument();
    expect(sheet.getByTestId('page-delete')).toBeInTheDocument();
  });

  it('on the phone, Later moves the page and Delete asks before it removes', async () => {
    await mounted({}, false);
    await enterDesign();
    fireEvent.click(openPhoneSheet().getAllByTestId('page-rail-item')[1]);
    await settled(['d0']);
    fireEvent.click(openPhoneSheet().getByTestId('page-move-later'));
    await saved(1);
    expect(savedDoc(0).pages.map((p) => p.id)).toEqual(['op', 'd1', 'd0']);
    fireEvent.click(within(screen.getByTestId('page-sheet')).getByTestId('page-delete'));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it('offers Arrange again only on a day page the user arranged', async () => {
    await mounted({ pages: [page('op', 'opener'), page('d1', 'day', { dayId: DAY1, dayNumber: 2 })] });
    await enterDesign();
    expect(itemNames(await openMenu('d1'))).not.toContain('Arrange againAutopilot');
  });

  it('hides Arrange again while the chapter fills by hand', async () => {
    await mounted({ fillMode: 'manual' });
    await enterDesign();
    expect(itemNames(await openMenu('d0')).some((name) => name?.startsWith('Arrange again'))).toBe(false);
  });

  it('puts Delete page last, in red', async () => {
    await mounted();
    await enterDesign();
    const items = within(await openMenu('d0')).getAllByRole('menuitem');
    expect(items[items.length - 1].className).toContain('danger');
  });

  it('Move earlier and Move later are off at the ends of the chapter', async () => {
    await mounted();
    await enterDesign();
    const first = within(await openMenu('d0')).getAllByRole('menuitem');
    expect(first[3]).toHaveAttribute('aria-disabled', 'true');
    expect(first[4]).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('Change layout shows the Layouts tab of the tray for that page', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-decor'));
    expect(screen.getByTestId('tray-tab-decor')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-change-layout'));
    await waitFor(() => expect(screen.getByTestId('tray-tab-layouts')).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('tray-panel')).toHaveTextContent('Photo grid');
  });

  it('a page without a layout says so on its flag, and the flag opens the Layouts tab', async () => {
    await mounted({ pages: [page('op', 'opener'), page('d1', 'day', { dayId: DAY1, dayNumber: 2 })] });
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-decor'));
    const empty = within(flagOf('d1')).getByTestId('page-flag-empty');
    expect(empty).toHaveTextContent('Empty, pick a layout');
    fireEvent.click(empty);
    await waitFor(() => expect(screen.getByTestId('tray-tab-layouts')).toHaveAttribute('aria-selected', 'true'));
  });

  it('Arrange again lays the same elements into a layout and hands the page to the mode; undo restores it', async () => {
    await mounted();
    await enterDesign();
    expect(flagOf('d0')).toHaveAttribute('data-arranged-by', 'user');
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-arrange-again'));
    await waitFor(() => expect(flagOf('d0')).toHaveAttribute('data-arranged-by', 'auto'));
    await saved(1);
    const page0 = savedDoc(0).pages.find((p) => p.id === 'd0')!;
    expect(page0.arrangedBy).toBe('auto');
    expect(page0.layoutId).toBeTruthy();
    expect(page0.elements.map((e) => e.id).sort()).toEqual(['quote-1', 'sticker-1']);

    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(flagOf('d0')).toHaveAttribute('data-arranged-by', 'user'));
  });

  it('Duplicate page adds a custom copy right behind it, with its own element ids; undo removes it', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-duplicate'));
    await saved(1);
    const doc = savedDoc(0);
    expect(doc.pages.map((p) => p.kind)).toEqual(['opener', 'day', 'custom', 'day']);
    const copy = doc.pages[2];
    expect(copy.elements.map((e) => e.type)).toEqual(['quote', 'sticker']);
    expect(copy.elements.map((e) => e.id)).not.toContain('quote-1');
    fireEvent.click(screen.getByTestId('design-undo'));
    await saved(2);
    expect(savedDoc(1).pages.map((p) => p.id)).toEqual(['op', 'd0', 'd1']);
  });

  it('Duplicate page is off at the page limit', async () => {
    const full = [page('op', 'opener'), ...Array.from({ length: CHAPTER_LIMITS.pages - 1 }, (_, i) => page(`c${i}`, 'custom', { arrangedBy: 'user' }))];
    await mounted({ pages: full });
    await enterDesign();
    expect(within(await openMenu('c0')).getByText('Duplicate page').closest('[role="menuitem"]')).toHaveAttribute('aria-disabled', 'true');
  });

  it('Move later swaps with the next page and saves the moved page as placed by hand', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await within(await openMenu('d0')).findByTestId('page-move-later'));
    await saved(1);
    const doc = savedDoc(0);
    expect(doc.pages.map((p) => p.id)).toEqual(['op', 'd1', 'd0']);
    expect(doc.pages[2].manuallyPositioned).toBe(true);
    fireEvent.click(screen.getByTestId('design-undo'));
    await saved(2);
    expect(savedDoc(1).pages.map((p) => p.id)).toEqual(['op', 'd0', 'd1']);
  });
});

describe('swiping in design mode', () => {
  const turnToDay = async () => {
    fireEvent.click(openPhoneSheet().getAllByTestId('page-rail-item')[1]);
    await settled(['d0']);
    await afterFade();
  };

  it('does not turn the page when the swipe starts on an element or in its text editor', async () => {
    await mounted({}, false);
    await enterDesign();
    await turnToDay();
    const book = screen.getByTestId('book');
    const element = document.querySelector<HTMLElement>('[data-testid="book-page"][data-mode="design"] [data-element-id="quote-1"]')!;
    const editor = element.querySelector('textarea')!;
    for (const [pointerId, target] of [[11, element], [12, editor]] as const) {
      fireEvent.pointerDown(target, { pointerId, clientX: 300, clientY: 300, button: 0 });
      fireEvent.pointerMove(book, { pointerId, clientX: 150, clientY: 300 });
      await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
      expect(pageKeys()).toEqual(['d0']);
      fireEvent.pointerUp(book, { pointerId });
    }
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
    expect(within(card).getByTestId('fill-mode-footer')).toHaveTextContent('Changing the mode affects the 2 pages you have not arranged yet. The other 1 stays as it is.');
    expect(within(card).getByTestId('fill-mode-autopilot').getAttribute('style')).toContain('var(--book-green-soft)');
    expect(within(card).getByTestId('fill-mode-assist').getAttribute('style')).not.toContain('var(--book-green-soft)');
    expect(within(card).getByTestId('fill-mode-band')).toBeInTheDocument();

    fireEvent.click(within(card).getByTestId('fill-mode-manual'));
    await waitFor(() => expect(within(screen.getByTestId('fill-mode-card')).getByTestId('fill-mode-manual')).toHaveAttribute('aria-checked', 'true'));
    expect(within(flagOf('op')).getByText('Manual')).toBeInTheDocument();
    expect(flagOf('d0')).toHaveTextContent('Arranged by you');

    fireEvent.click(within(screen.getByTestId('fill-mode-card')).getByTestId('fill-mode-done'));
    await waitFor(() => expect(screen.queryByTestId('fill-mode-card')).toBeNull());
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(within(flagOf('op')).getByText('Autopilot')).toBeInTheDocument());
  });

  it('states both counts even when no page is arranged yet', async () => {
    await mounted({ pages: [page('op', 'opener'), page('d1', 'day', { dayId: DAY1, dayNumber: 2 })] });
    await enterDesign();
    fireEvent.click(within(flagOf('op')).getByTestId('fill-mode-chip'));
    expect(within(await screen.findByTestId('fill-mode-card')).getByTestId('fill-mode-footer')).toHaveTextContent('Changing the mode affects the 2 pages you have not arranged yet. The other 0 stay as they are.');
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
