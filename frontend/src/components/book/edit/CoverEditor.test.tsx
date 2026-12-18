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

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), saveBook: vi.fn(), saveChapter: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveBook: mocks.saveBook, saveJournalChapter: mocks.saveChapter } },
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
  const router = createMemoryRouter([{ path: '*', element: <JournalBook onNavigateToAtlas={vi.fn()} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book-cover-face');
}

const enterDesign = async () => {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getByTestId('design-done')).toBeInTheDocument());
};

const openInside = async () => {
  fireEvent.click(screen.getByTestId('book-edge-next'));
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

describe('cover photo', () => {
  it('the photo front lists the images of the trips and a pick becomes the cover window', async () => {
    await mounted();
    await enterDesign();

    fireEvent.click(screen.getByTestId('cover-front-photo'));
    expect(screen.queryByTestId('photo-upload')).toBeNull();
    fireEvent.click(await screen.findByTestId('photo-choice-img-1'));

    await waitFor(() => expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-front', 'photo'));
    expect(screen.getByTestId('book-cover-window').querySelector('img')).toHaveAttribute('src', expect.stringContaining('img-1'));
    await waitFor(() => expect(mocks.saveBook).toHaveBeenCalled(), { timeout: 4000 });
    expect(savedBook(mocks.saveBook.mock.calls.length - 1).cover).toMatchObject({ front: 'photo', photoAttachmentId: 'img-1' });
  });
});
