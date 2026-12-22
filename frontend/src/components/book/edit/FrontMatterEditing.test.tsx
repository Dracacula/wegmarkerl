import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument, type JournalBookDocument } from '../domain/bookDocument';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { REDUCED_FADE_MS } from '../config/motion';
import { BOOK_LIMITS } from '../config/stage';
import { JournalBook } from '../JournalBook';
import { headerHost } from '../render/headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), saveBook: vi.fn(), saveChapter: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveBook: mocks.saveBook, saveJournalChapter: mocks.saveChapter } },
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

const TRIP = '00000000-0000-4000-8000-0000000000c1';
const DAY0 = '00000000-0000-4000-8000-0000000000c2';
const TODAY = '2026-06-15';
const NAME_LINE = 'Mara and Jonas, since 2021';

function journalResponse(): JournalResponseDto {
  const doc: JournalDocumentV2 = {
    version: 2,
    fillMode: 'autopilot',
    generatedDayKeys: [],
    removedDayKeys: [],
    pages: [
      { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [] },
      { id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'auto', elements: [] },
    ],
  };
  const chapter: JournalChapterDto = {
    id: 'ch', tripId: TRIP, isShared: false, ownerUserId: null, schemaVersion: 2, documentJson: JSON.stringify(doc),
    revision: 1, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
  };
  const trip = {
    tripId: TRIP, title: 'Trip A', startDate: '2026-06-14', endDate: null, countries: [], note: '', imageAttachmentIds: [], canUploadPhotos: true,
    stops: [], images: [{ id: 'img-1', label: 'Harbour', ownerType: 'Trip', ownerId: TRIP }],
    days: [{ dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false }],
    activeChapter: chapter,
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
}

function bookWith(patch: (doc: JournalBookDocument) => void = () => {}): JournalBookDto {
  const doc = defaultBookDocument();
  doc.cover.nameLine = NAME_LINE;
  patch(doc);
  return { documentJson: JSON.stringify(doc), revision: 1, updatedAt: null };
}

function setViewport() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') || query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function mounted(book: JournalBookDto = bookWith()) {
  mocks.journal.mockResolvedValue(journalResponse());
  mocks.book.mockResolvedValue(book);
  setViewport();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book-cover-face');
}

const enterDesign = async () => {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'true'));
};

const openInside = async () => {
  fireEvent.click(screen.getByTestId('book-turn-next'));
  await screen.findByTestId('book-endpaper', undefined, { timeout: 3000 });
  await new Promise((resolve) => setTimeout(resolve, REDUCED_FADE_MS + 60));
};

const typeInto = (node: HTMLElement, text: string) => {
  act(() => node.focus());
  node.textContent = text;
  fireEvent.input(node);
};

const savedBook = (call = 0): JournalBookDocument => JSON.parse(mocks.saveBook.mock.calls[call][0].documentJson);

beforeEach(() => {
  mocks.saveBook.mockImplementation(async (body: { documentJson: string; expectedRevision: number }) => ({
    documentJson: body.documentJson,
    revision: body.expectedRevision + 1,
    updatedAt: null,
  }));
});

afterEach(() => vi.clearAllMocks());

describe('editing the cover, bookplate and contents in place', () => {
  it('editing title updates cover and saves book after debounce', async () => {
    await mounted();
    await enterDesign();

    typeInto(screen.getByTestId('book-cover-title'), 'Places we went');

    expect(screen.getByTestId('book-cover-title')).toHaveTextContent('Places we went');
    expect(mocks.saveBook).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(savedBook().cover.title).toBe('Places we went');
  });

  it('bookplate mirrors name line until overridden, clearing restores mirroring', async () => {
    await mounted();
    await enterDesign();
    await openInside();

    const plate = () => screen.getByTestId('book-bookplate-name');
    expect(plate()).toHaveTextContent(NAME_LINE);

    typeInto(plate(), 'Mara & Jonas');
    fireEvent.blur(plate());
    await waitFor(() => expect(plate()).toHaveTextContent('Mara & Jonas'));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(savedBook().bookplate.nameOverride).toBe('Mara & Jonas');
    expect(savedBook().cover.nameLine).toBe(NAME_LINE);

    typeInto(plate(), '');
    fireEvent.blur(plate());
    await waitFor(() => expect(plate()).toHaveTextContent(NAME_LINE));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(savedBook(1).bookplate.nameOverride).toBeUndefined();
  });

  it('hiding a chapter strikes it through in design mode and removes it in read mode', async () => {
    await mounted();
    await enterDesign();
    await openInside();

    const row = () => screen.getByTestId('contents-row');
    fireEvent.click(within(row()).getByTestId('contents-hide'));

    expect(row()).toHaveAttribute('data-hidden', 'true');
    expect(within(row()).getByText('Trip A')).toHaveClass('line-through');
    expect(within(row()).getByTestId('contents-show-again')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.queryAllByTestId('contents-row')).toHaveLength(0));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook().contents.chapters[TRIP]).toEqual({ hidden: true });
  });

  it('undo reverts a linen change', async () => {
    await mounted();
    await enterDesign();
    const face = () => screen.getByTestId('book-cover-face');
    const before = face().getAttribute('data-linen');

    fireEvent.click(screen.getByTestId('cover-linen-navy'));
    expect(face()).toHaveAttribute('data-linen', 'navy');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover.linen).toBe('navy');

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(face()).toHaveAttribute('data-linen', before);
  });

  it('title input stops at 80 characters', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');

    typeInto(title, 'x'.repeat(100));
    expect(title.textContent).toHaveLength(BOOK_LIMITS.textChars);

    typeInto(title, 'ab');
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => `${'y'.repeat(120)}\nsecond line` } });
    act(() => {
      const selection = window.getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(title);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      title.dispatchEvent(paste);
    });

    expect(paste.defaultPrevented).toBe(true);
    expect(title.textContent).toHaveLength(BOOK_LIMITS.textChars);
    expect(title.textContent).not.toContain('\n');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover.title).toHaveLength(BOOK_LIMITS.textChars);
  });
});

describe('contents decor in design mode', () => {
  it('a sticker from the tray lands on the contents page and is saved with the book', async () => {
    await mounted();
    await enterDesign();
    await openInside();

    fireEvent.click(await screen.findByTestId('tray-tab-decor'));
    fireEvent.click(screen.getAllByTestId(/^tray-item-sticker-/)[0]);

    await waitFor(() => expect(document.querySelector('[data-testid="book-contents"]')!.parentElement!.querySelector('[data-element-type="sticker"]')).not.toBeNull());
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    const decor = savedBook(mocks.saveBook.mock.calls.length - 1).contents.decor;
    expect(decor).toHaveLength(1);
    expect(decor[0].type).toBe('sticker');
  });

  it('the tray of the contents page offers photos and stickers only, nothing that belongs to a chapter', async () => {
    await mounted();
    await enterDesign();
    await openInside();

    await screen.findByTestId('tray');
    expect(screen.queryByTestId('tray-tab-layouts')).toBeNull();
    expect(screen.queryByTestId('tray-tab-trip')).toBeNull();
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    expect(screen.getByTestId('tray-item-photo')).toBeInTheDocument();
    expect(screen.queryByTestId('tray-item-map')).toBeNull();
    expect(screen.queryByTestId('tray-item-note')).toBeNull();
  });
});

describe('the contents tab of the toolbox', () => {
  const list = () => screen.getByTestId('contents-list');
  const opened = async () => {
    await mounted();
    await enterDesign();
    await openInside();
    await screen.findByTestId('tray');
  };

  it('opens first on the contents page with Design and Days, Ledger and the auto days shown', async () => {
    await opened();
    expect(screen.getByTestId('tray-tab-page-contents')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('contents-design-ledger')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('contents-days-current')).toHaveAttribute('aria-pressed', 'true');
    expect(list()).toHaveAttribute('data-design', 'ledger');
  });

  it('leaves the tab to the other groups and is not there on the cover', async () => {
    await opened();
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    expect(screen.queryByTestId('contents-design-route')).toBeNull();
    fireEvent.click(screen.getByTestId('tray-tab-page-contents'));
    expect(screen.getByTestId('contents-design-route')).toBeInTheDocument();
  });

  it('a design pick redraws the page, saves with the book and undoes in one step', async () => {
    await opened();
    fireEvent.click(screen.getByTestId('contents-design-route'));
    expect(list()).toHaveAttribute('data-design', 'route');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).contents.design).toBe('route');

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(list()).toHaveAttribute('data-design', 'ledger');
  });

  it('a days pick lists the day rows and undoes in one step', async () => {
    await opened();
    expect(screen.queryAllByTestId('contents-day')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('contents-days-all'));
    expect(screen.getAllByTestId('contents-day').length).toBeGreaterThan(0);
    expect(screen.getByTestId('contents-days-all')).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).contents.days).toBe('all');

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.queryAllByTestId('contents-day')).toHaveLength(0);
    expect(screen.getByTestId('contents-days-current')).toHaveAttribute('aria-pressed', 'true');
  });

  it('picking what is already chosen makes no undo step', async () => {
    await opened();
    fireEvent.click(screen.getByTestId('contents-design-ledger'));
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });
});

describe('the bookplate tab of the toolbox', () => {
  const plate = () => screen.getByTestId('book-bookplate');
  const opened = async () => {
    await mounted();
    await enterDesign();
    await openInside();
    await screen.findByTestId('tray');
  };

  it('is not there on the cover', async () => {
    await mounted();
    await enterDesign();
    await screen.findByTestId('tray');
    expect(screen.queryByTestId('tray-tab-page-bookplate')).toBeNull();
  });

  it('sits beside the contents tab while the inside cover is on screen, the contents page staying first', async () => {
    await opened();
    expect(screen.getByTestId('tray-tab-page-bookplate')).toBeInTheDocument();
    expect(screen.getByTestId('tray-tab-page-contents')).toHaveAttribute('aria-selected', 'true');
  });

  it('pressing the inside cover brings its tab forward, with the three designs and the ex libris chosen', async () => {
    await opened();
    fireEvent.pointerDown(screen.getByTestId('book-endpaper'));
    expect(screen.getByTestId('tray-tab-page-bookplate')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('bookplate-design-ex-libris')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('bookplate-design-luggage-tag')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('bookplate-design-library-card')).toBeInTheDocument();
  });

  it('a design pick redraws the plate, saves with the book and undoes in one step', async () => {
    await opened();
    fireEvent.click(screen.getByTestId('tray-tab-page-bookplate'));
    fireEvent.click(screen.getByTestId('bookplate-design-luggage-tag'));
    expect(plate()).toHaveAttribute('data-design', 'luggage-tag');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).bookplate.design).toBe('luggage-tag');

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(plate()).toHaveAttribute('data-design', 'ex-libris');
    fireEvent.click(screen.getByTestId('design-redo'));
    expect(plate()).toHaveAttribute('data-design', 'luggage-tag');
  });

  it('picking what is already chosen makes no undo step', async () => {
    await opened();
    fireEvent.click(screen.getByTestId('tray-tab-page-bookplate'));
    fireEvent.click(screen.getByTestId('bookplate-design-ex-libris'));
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('the note is typed in place on a design that has one, saved, and an emptied note is stored as absent', async () => {
    await mounted(bookWith((doc) => void (doc.bookplate.design = 'library-card')));
    await enterDesign();
    await openInside();

    typeInto(screen.getByTestId('book-bookplate-note'), 'Return to Graz');
    fireEvent.blur(screen.getByTestId('book-bookplate-note'));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(savedBook().bookplate.note).toBe('Return to Graz');

    typeInto(screen.getByTestId('book-bookplate-note'), '');
    fireEvent.blur(screen.getByTestId('book-bookplate-note'));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(savedBook(1).bookplate.note).toBeUndefined();
  });

  it('a sticker added while the inside cover is pressed lands on the bookplate page, not on the contents', async () => {
    await opened();
    fireEvent.pointerDown(screen.getByTestId('book-endpaper'));
    fireEvent.click(await screen.findByTestId('tray-tab-decor'));
    fireEvent.click(screen.getAllByTestId(/^tray-item-sticker-/)[0]);

    await waitFor(() => expect(screen.getByTestId('book-endpaper').closest('[data-testid="book-page"]')!.querySelector('[data-element-type="sticker"]')).not.toBeNull());
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    const saved = savedBook(mocks.saveBook.mock.calls.length - 1);
    expect(saved.bookplate.decor).toHaveLength(1);
    expect(saved.contents.decor).toHaveLength(0);

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.getByTestId('book-endpaper').closest('[data-testid="book-page"]')!.querySelector('[data-element-type="sticker"]')).toBeNull();
  });
});

describe('the cover toolbox', () => {
  const tab = (id: string) => screen.getByTestId(`tray-tab-${id}`);
  const face = () => screen.getByTestId('book-cover-face');

  it('takes the place of the page tray on the cover with Material, Label and Photo, Material first', async () => {
    await mounted();
    expect(screen.queryByTestId('tray')).toBeNull();
    await enterDesign();

    const tabs = within(await screen.findByTestId('tray')).getAllByRole('tab');
    expect(tabs.map((node) => node.textContent)).toEqual(['Material', 'Label', 'Photo']);
    expect(tab('material')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('cover-linen-forest')).toBeInTheDocument();
    expect(screen.getByTestId('cover-foil-brass')).toBeInTheDocument();
    expect(screen.getByTestId('cover-emblem-compass')).toBeInTheDocument();
    expect(screen.queryByTestId('material-samples')).toBeNull();
  });

  it('gives the tray back when the book turns off the cover and when design ends', async () => {
    await mounted();
    await enterDesign();
    await openInside();
    expect(screen.queryByTestId('tray-tab-material')).toBeNull();
    expect(screen.getByTestId('tray-tab-memories')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.queryByTestId('tray')).toBeNull());
  });

  it('a foil pick is one undo step', async () => {
    await mounted();
    await enterDesign();
    const before = face().getAttribute('data-foil');
    fireEvent.click(screen.getByTestId('cover-foil-silver'));
    expect(face()).toHaveAttribute('data-foil', 'silver');
    expect(screen.getByTestId('cover-foil-silver')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(face()).toHaveAttribute('data-foil', before);
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('Label None and Plate switch the front and each is undoable', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'label'; }));
    await enterDesign();
    fireEvent.click(tab('label'));
    expect(tab('label')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('cover-shape-label')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('cover-shape-plain')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('cover-shape-plain'));
    expect(face()).toHaveAttribute('data-front', 'plain');
    expect(screen.getByTestId('cover-shape-plain')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('cover-shape-label'));
    expect(face()).toHaveAttribute('data-front', 'label');

    fireEvent.click(screen.getByTestId('design-undo'));
    expect(face()).toHaveAttribute('data-front', 'plain');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(face()).toHaveAttribute('data-front', 'label');
  });

  it('the Label text field writes the name line', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'label'; }));
    await enterDesign();
    fireEvent.click(tab('label'));
    const field = screen.getByTestId('cover-name-input');
    expect(field).toHaveTextContent(NAME_LINE);

    typeInto(field, 'Norway 2026');
    expect(within(screen.getByTestId('book-cover-label')).getByTestId('book-cover-name')).toHaveTextContent('Norway 2026');
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover.nameLine).toBe('Norway 2026');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(field).toHaveTextContent(NAME_LINE);
  });

  it('Escape in the Label text field restores what it held at focus and leaves no undo step', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'label'; }));
    await enterDesign();
    fireEvent.click(tab('label'));
    const field = screen.getByTestId('cover-name-input');

    typeInto(field, 'Norway');
    await waitFor(() => expect(screen.getByTestId('design-undo')).toBeEnabled(), { timeout: 2000 });
    typeInto(field, 'Norway 2026');
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(field).toHaveTextContent(NAME_LINE);
    expect(within(screen.getByTestId('book-cover-label')).getByTestId('book-cover-name')).toHaveTextContent(NAME_LINE);
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('the Label text stops at the book limit and Enter leaves the field', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(tab('label'));
    const field = screen.getByTestId('cover-name-input');
    typeInto(field, 'x'.repeat(100));
    expect(field.textContent).toHaveLength(BOOK_LIMITS.textChars);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(document.activeElement).not.toBe(field);
  });

  it('a photo tile with no photo opens the picker and a pick becomes the cover window', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(tab('photo'));

    fireEvent.click(screen.getByTestId('cover-photo-tile'));
    expect(screen.queryByTestId('photo-upload')).toBeNull();
    fireEvent.click(await screen.findByTestId('photo-choice-img-1'));
    await screen.findByTestId('photo-fit-dialog');
    expect(screen.queryByTestId('fit-shape-square')).toBeNull();
    fireEvent.change(screen.getByTestId('fit-zoom'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('fit-done'));

    await waitFor(() => expect(face()).toHaveAttribute('data-front', 'photo'));
    expect(screen.getByTestId('book-cover-window').querySelector('img')).toHaveAttribute('src', expect.stringContaining('img-1'));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover).toMatchObject({ front: 'photo', photoAttachmentId: 'img-1', photoFit: { x: 0.5, y: 0.5, zoom: 2 } });
  });

  it('Fit opens the step for the photo on the cover, keeps its crop until it is changed and is one undo step', async () => {
    const stored = { x: 0.2, y: 0.5, zoom: 1.5 };
    await mounted(bookWith((d) => { d.cover.front = 'photo'; d.cover.photoAttachmentId = 'img-1'; d.cover.photoFit = stored; }));
    await enterDesign();
    fireEvent.click(tab('photo'));
    const shown = () => (screen.getByTestId('book-cover-window').querySelector('img') as HTMLImageElement).style.width;
    expect(shown()).toBe('150%');
    expect(screen.getByTestId('cover-photo-tile').querySelector('img')).toHaveStyle({ width: '150%' });

    fireEvent.click(screen.getByTestId('cover-photo-fit'));
    await screen.findByTestId('photo-fit-dialog');
    expect(screen.getByTestId('fit-zoom')).toHaveValue('1.5');
    expect(screen.queryByText('Back')).toBeNull();
    fireEvent.click(screen.getByTestId('fit-reset'));
    fireEvent.click(screen.getByTestId('fit-done'));
    await waitFor(() => expect(shown()).toBe(''));
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(shown()).toBe('150%');
  });

  it('closing the step leaves the cover as it was, and a new photo does not inherit the old crop', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'photo'; d.cover.photoAttachmentId = 'img-0'; d.cover.photoFit = { x: 0, y: 0, zoom: 3 }; }));
    await enterDesign();
    fireEvent.click(tab('photo'));
    const image = () => screen.getByTestId('book-cover-window').querySelector('img') as HTMLImageElement;
    const replace = async () => {
      fireEvent.click(screen.getByTestId('cover-photo-replace'));
      fireEvent.click(await screen.findByTestId('photo-choice-img-1'));
      await screen.findByTestId('photo-fit-dialog');
    };
    await replace();
    fireEvent.click(within(screen.getByTestId('photo-fit-dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByTestId('photo-fit-dialog')).toBeNull());
    expect(image().src).toContain('img-0');
    expect(image().style.width).toBe('300%');

    await replace();
    fireEvent.click(screen.getByTestId('fit-done'));
    await waitFor(() => expect(image().src).toContain('img-1'));
    expect(image().style.width).toBe('');
  });

  it('without a photo there is nothing to fit', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(tab('photo'));
    expect(screen.queryByTestId('cover-photo-fit')).toBeNull();
  });

  it('with a photo the tile switches back to it, Replace asks for another and None makes the cover plain', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'plain'; d.cover.photoAttachmentId = 'img-1'; }));
    await enterDesign();
    fireEvent.click(tab('photo'));
    expect(screen.getByTestId('cover-photo-tile')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('cover-shape-plain')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('cover-photo-tile'));
    expect(face()).toHaveAttribute('data-front', 'photo');
    expect(screen.queryByTestId('photo-choice-img-1')).toBeNull();

    fireEvent.click(screen.getByTestId('cover-photo-replace'));
    expect(await screen.findByTestId('photo-choice-img-1')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('photo-choice-img-1')).toBeNull());

    fireEvent.click(screen.getByTestId('cover-shape-plain'));
    expect(face()).toHaveAttribute('data-front', 'plain');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(face()).toHaveAttribute('data-front', 'photo');
  });

  it('pressing the label on the cover opens the Label tab, pressing the photo window opens the Photo tab', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'label'; }));
    await enterDesign();
    expect(tab('material')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTestId('book-cover-label'));
    expect(tab('label')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab('material'));
    fireEvent.click(screen.getByTestId('book-cover-label'));
    expect(tab('label')).toHaveAttribute('aria-selected', 'true');
  });

  it('pressing the photo window opens the Photo tab', async () => {
    await mounted();
    await enterDesign();
    expect(tab('material')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTestId('book-cover-window'));
    expect(tab('photo')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('the label on the cover', () => {
  it('is sunk into the board with an inset shadow, in reading and in design', async () => {
    await mounted(bookWith((d) => { d.cover.front = 'label'; }));
    expect(within(screen.getByTestId('book-cover-label')).getByTestId('book-cover-label-inset')).toBeInTheDocument();
  });
});

describe('typed fields keep their promises', () => {
  const survivingTitles = () => mocks.saveBook.mock.calls.map((call) => JSON.parse(call[0].documentJson).cover.title);

  it('Escape restores the text from when the field got focus and leaves no undo step', async () => {
    await mounted(bookWith((d) => { d.cover.title = 'Original'; }));
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');

    typeInto(title, 'Alps');
    await waitFor(() => expect(screen.getByTestId('design-undo')).toBeEnabled(), { timeout: 2000 });
    typeInto(title, 'Alps and more');
    fireEvent.keyDown(title, { key: 'Escape' });

    expect(title).toHaveTextContent('Original');
    expect(screen.getByTestId('design-undo')).toBeDisabled();
    expect(document.activeElement).not.toBe(title);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(title).toHaveTextContent('Original');
    expect(screen.getByTestId('design-undo')).toBeDisabled();
    expect(survivingTitles().at(-1) ?? 'Original').toBe('Original');
  });

  it('Escape on an untouched title keeps the default and does nothing else', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');
    act(() => title.focus());
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(title).toHaveTextContent('My journal');
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('Enter commits the text and leaves the field', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');
    typeInto(title, 'Alps');
    fireEvent.keyDown(title, { key: 'Enter' });
    expect(document.activeElement).not.toBe(title);
    expect(title).toHaveTextContent('Alps');
    expect(screen.getByTestId('design-undo')).toBeEnabled();
  });

  it('an Enter that confirms an IME candidate does not leave the field, and the cap waits for the composition to end', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');
    act(() => title.focus());

    fireEvent.compositionStart(title);
    title.textContent = 'あ'.repeat(100);
    fireEvent.input(title, { isComposing: true });
    expect(title.textContent).toHaveLength(100);

    fireEvent.keyDown(title, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(document.activeElement).toBe(title);

    fireEvent.compositionEnd(title);
    expect(title.textContent).toHaveLength(BOOK_LIMITS.textChars);
    fireEvent.keyDown(title, { key: 'Enter' });
    expect(document.activeElement).not.toBe(title);
  });

  it('a field that keeps focus follows undo and redo', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');

    typeInto(title, 'Alps');
    await waitFor(() => expect(screen.getByTestId('design-undo')).toBeEnabled(), { timeout: 2000 });
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(document.activeElement).toBe(title);
    expect(title).toHaveTextContent('My journal');

    fireEvent.click(screen.getByTestId('design-redo'));
    expect(title).toHaveTextContent('Alps');
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover.title).toBe('Alps');
  });
});

describe('Escape after the history moved under a focused field', () => {
  it('shows what the book holds now and does not rewind anything', async () => {
    await mounted();
    await enterDesign();
    const title = screen.getByTestId('book-cover-title');

    typeInto(title, 'First');
    fireEvent.keyDown(title, { key: 'Enter' });
    await waitFor(() => expect(screen.getByTestId('design-undo')).toBeEnabled());

    typeInto(title, 'Second');
    await waitFor(() => expect(screen.getByTestId('design-redo')).toBeDisabled());
    await new Promise((resolve) => setTimeout(resolve, 700));
    fireEvent.click(screen.getByTestId('design-undo'));
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(document.activeElement).toBe(title);
    expect(title).toHaveTextContent('My journal');

    fireEvent.keyDown(title, { key: 'Escape' });
    expect(title).toHaveTextContent('My journal');
    expect(screen.getByTestId('design-redo')).toBeEnabled();
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });
});

describe('the contents flag and the photo window in design mode', () => {
  it('the contents page carries a paper flag with its name and no page number', async () => {
    await mounted();
    expect(screen.queryByTestId('contents-flag')).toBeNull();
    await enterDesign();
    await openInside();
    const flag = screen.getByTestId('contents-flag');
    expect(flag).toHaveTextContent('Contents');
    expect(flag).not.toHaveTextContent(/page/i);
    expect(flag).toHaveTextContent('Lists itself');
    expect(within(flag).queryByRole('button')).toBeNull();
    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.queryByTestId('contents-flag')).toBeNull());
  });

  it('a photo front without a photo shows an empty window that opens the picker, while reading drops the window but keeps the name line', async () => {
    await mounted();
    expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-front', 'photo');
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
    expect(screen.queryByTestId('book-cover-label')).toBeNull();

    await enterDesign();
    const window = await screen.findByTestId('book-cover-window');
    expect(window).toHaveAttribute('data-empty', 'true');
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    fireEvent.click(within(window).getByRole('button', { name: 'Choose a cover photo' }));
    fireEvent.click(await screen.findByTestId('photo-choice-img-1'));
    fireEvent.click(await screen.findByTestId('fit-done'));
    await waitFor(() => expect(screen.getByTestId('book-cover-window').querySelector('img')).not.toBeNull());

    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.getByTestId('read-toggle')).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByTestId('book-cover-window').querySelector('img')).not.toBeNull();
  });
});
