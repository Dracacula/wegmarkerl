import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../pointerEvent.testutil';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalResponseDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { chapterDto, enterDesign, journalResponse, journalTrip, renderJournalBook, stubViewport } from '../bookHarness.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: vi.fn() } },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('../render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

beforeAll(() => setAppLocale('en'));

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

function response(): JournalResponseDto {
  const trip = journalTrip({
    tripId: TRIP,
    days: [{ dayId: DAY, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Day 1', isUpcoming: false }],
    activeChapter: chapterDto(TRIP, {
      fillMode: 'manual',
      pages: [page('op', 'opener'), page('d0', 'day', DAY, [photo, note, sticker, stamp])],
    }),
  });
  return journalResponse([trip], '2026-06-15');
}

const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

async function mounted() {
  stubViewport();
  renderJournalBook({ initialTripId: TRIP });
  await screen.findByTestId('book');
  await screen.findByTestId('book-element-photo-1');
}

const photoEl = () => screen.getAllByTestId('book-element-photo-1').find((el) => !el.closest('[data-testid="book-parked"]'))!;
const tap = (el: Element, pointerType = 'mouse') => {
  fireEvent.pointerDown(el, { pointerId: 1, pointerType, clientX: 200, clientY: 200, button: 0 });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType, clientX: 200, clientY: 200 });
};
const enterDesignFromOff = async () => {
  expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'false');
  await enterDesign();
};

describe('design mode', () => {
  beforeEach(() => {
    mocks.journal.mockResolvedValue(response());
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
    await enterDesignFromOff();
    tap(photoEl());
    expect(await screen.findByTestId('selection-thread')).toBeInTheDocument();
    expect(screen.getByTestId('item-tag')).toBeInTheDocument();
    expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('read-toggle')).toHaveAttribute('aria-checked', 'false');
  });

  it('leaving design mode clears the selection', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.queryByTestId('selection-thread')).toBeNull());
    expect(screen.getByTestId('read-toggle')).toHaveAttribute('aria-checked', 'true');
  });

  it('the rotate knob sits on the top edge of the thread', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(photoEl());
    const knob = (await screen.findByTestId('selection-thread')).querySelector('[data-handle="rotate"]') as HTMLElement;
    expect(knob.style.top).toBe('0px');
  });

  it('touch-action none applies to the selected item only', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    expect(photoEl().style.touchAction).toBe('none');
    expect(screen.getByTestId('book-element-note-1').style.touchAction).toBe('');
  });

  it('the selected item gives touch back to its text editor while a field inside has focus', async () => {
    await mounted();
    await enterDesignFromOff();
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

  it('Escape mid-carry returns the item with no change and keeps it selected', async () => {
    await mounted();
    await enterDesignFromOff();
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
    await enterDesignFromOff();
    tap(screen.getByTestId('book-element-note-1'));
    expect(await screen.findByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('option-variant-sticky'));
    await waitFor(() => expect(screen.getByTestId('option-variant-sticky')).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(screen.getByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true'));
  });

  it('a type without options shows no element tab', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(screen.getByTestId('book-element-sticker-1'));
    await screen.findByTestId('item-tag');
    expect(screen.queryByTestId('tray-tab-element')).toBeNull();
  });

  it('offers Duplicate for a note but not for a stamp, which the chapter keeps once per country', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(screen.getByTestId('book-element-note-1'));
    await screen.findByTestId('item-tag');
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument();
    tap(screen.getByTestId('book-element-stamp-1'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull());
    expect(screen.getByTestId('item-tag')).toBeInTheDocument();
  });

  it('Move to page moves the item to the chosen page', async () => {
    await mounted();
    await enterDesignFromOff();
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
    await enterDesignFromOff();
    tap(photoEl());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByTestId('book-element-photo-1')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByTestId('book-element-photo-1')).toBeInTheDocument();
  });

  it('arrow key nudges selected item by 0.5 %', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(photoEl().style.left).toBe(`${PHOTO_X + 0.5}%`));
  });

  it('Escape clears selection', async () => {
    await mounted();
    await enterDesignFromOff();
    tap(photoEl());
    await screen.findByTestId('selection-thread');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('selection-thread')).toBeNull());
  });
});
