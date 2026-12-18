import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { JournalBook } from '../JournalBook';
import { headerHost } from '../render/headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: vi.fn() } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}) }));
vi.mock('../render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

beforeAll(() => {
  setAppLocale('en');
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

const TRIP = '00000000-0000-4000-8000-0000000000a1';
const DAY = '00000000-0000-4000-8000-0000000000a2';
const PHOTO_X = 10;

const photo = {
  id: 'photo-1',
  type: 'photo',
  attachmentId: 'att-1',
  frame: 'clean',
  x: PHOTO_X,
  y: 30,
  w: 60,
  h: 40,
  rotation: 0,
  zIndex: 1,
} as JournalElement;

const note = { id: 'note-1', type: 'note', text: 'hello', fontScale: 1, variant: 'lined', x: 10, y: 75, w: 40, h: 15, rotation: 0, zIndex: 2 } as JournalElement;
const sticker = { id: 'sticker-1', type: 'sticker', stickerId: 'brass-pin', x: 70, y: 75, w: 10, h: 8, rotation: 0, zIndex: 3 } as JournalElement;

const stamp = { id: 'stamp-1', type: 'stamp', countryCode: 'PT', x: 60, y: 5, w: 25, h: 18, rotation: 0, zIndex: 4 } as JournalElement;

const page = (id: string, kind: JournalPageDocV2['kind'], dayId?: string, elements: JournalElement[] = []) =>
  ({ id, kind, ...(dayId ? { dayId, dayNumber: 1 } : {}), arrangedBy: 'auto', elements }) as JournalPageDocV2;

function journalResponse(): JournalResponseDto {
  const chapter: JournalChapterDto = {
    id: 'ch',
    tripId: TRIP,
    isShared: false,
    ownerUserId: null,
    schemaVersion: 2,
    documentJson: JSON.stringify({
      version: 2,
      fillMode: 'manual',
      generatedDayKeys: [],
      removedDayKeys: [],
      pages: [page('op', 'opener'), page('d0', 'day', DAY, [photo, note, sticker, stamp])],
    }),
    revision: 1,
    canEdit: true,
    updatedByUserId: null,
    updatedByDisplayName: null,
    createdAt: '',
    updatedAt: '',
  };
  const trip = {
    tripId: TRIP,
    title: 'Trip A',
    startDate: '2026-06-14',
    endDate: null,
    countries: [],
    stops: [],
    note: '',
    imageAttachmentIds: [],
    images: [],
    canUploadPhotos: true,
    days: [{ dayId: DAY, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Day 1', isUpcoming: false }],
    activeChapter: chapter,
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: '2026-06-15' };
}

const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

function setDesktop() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function mounted() {
  setDesktop();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={TRIP} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
  await screen.findByTestId('book-element-photo-1');
}

const photoEl = () => screen.getByTestId('book-element-photo-1');
const tap = (el: Element, pointerType = 'mouse') => {
  fireEvent.pointerDown(el, { pointerId: 1, pointerType, clientX: 200, clientY: 200, button: 0 });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType, clientX: 200, clientY: 200 });
};
const enterDesign = async () => {
  expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getAllByTestId('book-page')[0]).toHaveAttribute('data-mode', 'design'));
};

describe('design mode', () => {
  beforeEach(() => {
    mocks.journal.mockResolvedValue(journalResponse());
    mocks.book.mockResolvedValue(bookDto);
  });
  afterEach(() => vi.clearAllMocks());

  it('read mode: pointer drag on an item does not move it', async () => {
    await mounted();
    const before = photoEl().style.left;
    fireEvent.pointerDown(photoEl(), { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { pointerId: 1, clientX: 260, clientY: 240 });
    fireEvent.pointerUp(screen.getByTestId('book'), { pointerId: 1, clientX: 260, clientY: 240 });
    expect(photoEl().style.left).toBe(before);
    expect(screen.queryByTestId('item-tag')).toBeNull();
  });

  it('design mode: selecting shows thread and tag', async () => {
    await mounted();
    expect(screen.queryByTestId('selection-thread')).toBeNull();
    await enterDesign();
    tap(photoEl());
    expect(await screen.findByTestId('selection-thread')).toBeInTheDocument();
    expect(screen.getByTestId('item-tag')).toBeInTheDocument();
    expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('read-toggle')).toHaveAttribute('aria-checked', 'false');
  });

  it('leaving design mode clears the selection', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.click(screen.getByTestId('design-done'));
    await waitFor(() => expect(screen.queryByTestId('selection-thread')).toBeNull());
    expect(screen.queryByTestId('design-done')).toBeNull();
    expect(screen.getByTestId('read-toggle')).toHaveAttribute('aria-checked', 'true');
  });

  it('the rotate knob sits on the top edge of the thread', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    const knob = (await screen.findByTestId('selection-thread')).querySelector('[data-handle="rotate"]') as HTMLElement;
    expect(knob.style.top).toBe('0px');
  });

  it('touch-action none applies to the selected item only', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    expect(photoEl().style.touchAction).toBe('none');
    expect(screen.getByTestId('book-element-note-1').style.touchAction).toBe('');
  });

  it('the selected item gives touch back to its text editor while a field inside has focus', async () => {
    await mounted();
    await enterDesign();
    const noteEl = screen.getByTestId('book-element-note-1');
    tap(noteEl);
    await screen.findByTestId('selection-thread');
    expect(noteEl.style.touchAction).toBe('none');
    const field = document.createElement('textarea');
    noteEl.appendChild(field);
    fireEvent.focusIn(field);
    await waitFor(() => expect(noteEl.style.touchAction).not.toBe('none'));
    fireEvent.focusOut(field);
    await waitFor(() => expect(noteEl.style.touchAction).toBe('none'));
  });

  it('Done is the green primary button', async () => {
    await mounted();
    await enterDesign();
    expect(screen.getByTestId('design-done').style.background).toContain('--book-green');
  });

  it('Escape mid-carry returns the item with no change and keeps it selected', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    const before = photoEl().style.left;
    fireEvent.pointerDown(photoEl(), { pointerId: 2, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { pointerId: 2, clientX: 240, clientY: 230 });
    expect(screen.getByTestId('carried-clone')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('carried-clone')).toBeNull();
    expect(screen.getByTestId('selection-thread')).toBeInTheDocument();
    fireEvent.pointerUp(screen.getByTestId('book'), { pointerId: 2, clientX: 240, clientY: 230 });
    expect(photoEl().style.left).toBe(before);
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('a note design change commits through history and undo restores it', async () => {
    await mounted();
    await enterDesign();
    tap(screen.getByTestId('book-element-note-1'));
    fireEvent.click(await screen.findByTestId('item-style'));
    expect(await screen.findByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('option-variant-sticky'));
    await waitFor(() => expect(screen.getByTestId('option-variant-sticky')).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(screen.getByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true'));
  });

  it('a type without options shows no style control', async () => {
    await mounted();
    await enterDesign();
    tap(screen.getByTestId('book-element-sticker-1'));
    await screen.findByTestId('item-tag');
    expect(screen.queryByTestId('item-style')).toBeNull();
  });

  it('offers Duplicate for a note but not for a stamp, which the chapter keeps once per country', async () => {
    await mounted();
    await enterDesign();
    tap(screen.getByTestId('book-element-note-1'));
    await screen.findByTestId('item-tag');
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument();
    tap(screen.getByTestId('book-element-stamp-1'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull());
    expect(screen.getByTestId('item-tag')).toBeInTheDocument();
  });

  it('Move to page moves the item to the chosen page', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    fireEvent.click(await screen.findByRole('button', { name: 'Move to page…' }));
    const dayChoice = await screen.findByTestId('move-target-d0');
    expect(dayChoice).toBeDisabled();
    fireEvent.click(screen.getByTestId('move-target-op'));
    await waitFor(() => {
      const opener = screen.getAllByTestId('book-page').find((p) => p.getAttribute('data-page-key') === `${TRIP}:op`)!;
      expect(within(opener).getByTestId('book-element-photo-1')).toBeInTheDocument();
    });
  });

  it('Delete in the tag removes the item and undo restores it', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByTestId('book-element-photo-1')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByTestId('book-element-photo-1')).toBeInTheDocument();
  });

  it('arrow key nudges selected item by 0.5 %', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(photoEl().style.left).toBe(`${PHOTO_X + 0.5}%`));
  });

  it('Escape clears selection', async () => {
    await mounted();
    await enterDesign();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('selection-thread')).toBeNull());
  });
});
