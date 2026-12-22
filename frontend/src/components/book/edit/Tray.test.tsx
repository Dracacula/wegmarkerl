import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import { ApiError } from '@/lib/api';
import type { JournalBookDto, JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import { findLayout } from '../domain/catalog';
import type { FillMode, JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { JournalBook } from '../JournalBook';
import { Tray, type TrayProps } from './Tray';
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
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? 'mouse';
    }
  }
  Object.defineProperty(globalThis, 'PointerEvent', { configurable: true, writable: true, value: TestPointerEvent });
});

const TRIP = '00000000-0000-4000-8000-0000000000b1';
const DAY0 = '00000000-0000-4000-8000-0000000000b2';
const DAY1 = '00000000-0000-4000-8000-0000000000b3';
const TODAY = '2026-06-15';

const el = (extra: Record<string, unknown>) => ({ rotation: 0, zIndex: 1, ...extra }) as unknown as JournalElement;
const photo = el({ id: 'photo-1', type: 'photo', attachmentId: 'att-1', frame: 'clean', x: 10, y: 30, w: 60, h: 40 });
const note = el({ id: 'note-1', type: 'note', text: 'hello', fontScale: 1, variant: 'lined', x: 10, y: 75, w: 40, h: 15, zIndex: 2 });
const sticker = el({ id: 'sticker-1', type: 'sticker', stickerId: 'brass-pin', x: 70, y: 75, w: 10, h: 8, zIndex: 3 });

const page = (id: string, kind: JournalPageDocV2['kind'], extra: Partial<JournalPageDocV2> = {}, elements: JournalElement[] = []) =>
  ({ id, kind, arrangedBy: 'auto', ...extra, elements }) as JournalPageDocV2;

interface Setup {
  fillMode?: FillMode;
  pages?: JournalPageDocV2[];
  trip?: Partial<JournalTripDto>;
}

function journalResponse({ fillMode = 'manual', pages, trip: tripOverrides = {} }: Setup): JournalResponseDto {
  const doc: JournalDocumentV2 = {
    version: 2,
    fillMode,
    generatedDayKeys: [],
    removedDayKeys: [],
    pages: pages ?? [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo, note, sticker])],
  };
  const chapter: JournalChapterDto = {
    id: 'ch', tripId: TRIP, isShared: false, ownerUserId: null, schemaVersion: 2, documentJson: JSON.stringify(doc),
    revision: 1, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '',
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
    days: [
      { dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false },
      { dayId: DAY1, dayNumber: 2, kind: 'Day', date: TODAY, title: 'Harbour', isUpcoming: false },
    ],
    activeChapter: chapter,
    ...tripOverrides,
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
}

const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

function setDesktop(wide = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') || (wide && query.includes('min-width: 1280px')),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function mounted(setup: Setup = {}, waitFor_ = 'book-element-photo-1', wide = false) {
  mocks.journal.mockResolvedValue(journalResponse(setup));
  mocks.book.mockResolvedValue(bookDto);
  setDesktop(wide);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={TRIP} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
  await screen.findByTestId(waitFor_);
}

const enterDesign = async () => {
  fireEvent.click(screen.getByTestId('design-toggle'));
  await waitFor(() => expect(screen.getAllByTestId('book-page')[0]).toHaveAttribute('data-mode', 'design'));
};
const openTab = (id: string) => fireEvent.click(screen.getByTestId(`tray-tab-${id}`));
const elementNodes = () => screen.getAllByTestId(/^book-element-/).map((n) => n.getAttribute('data-testid')!.replace('book-element-', ''));

describe('tray in design mode', () => {
  afterEach(() => vi.clearAllMocks());

  it('Layouts tab is first and titled for the current day', async () => {
    await mounted();
    await enterDesign();
    const tabs = await screen.findAllByRole('tab');
    expect(tabs[0]).toHaveAccessibleName('Layouts for Day 1');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs.map((t) => t.getAttribute('data-testid'))).toEqual(['tray-tab-layouts', 'tray-tab-trip', 'tray-tab-memories', 'tray-tab-decor', 'tray-tab-page-markers', 'tray-tab-page-chapter-tab']);
  });

  it('the chapter tab is opened by hand, picks a colour and divider on the fore-edge tab, and undo restores them', async () => {
    await mounted();
    await enterDesign();
    expect(await screen.findByTestId('tray-tab-layouts')).toHaveAttribute('aria-selected', 'true');
    const tabOf = () => screen.getAllByTestId('chapter-tab').find((el) => el.textContent?.includes('Trip A'))!;
    const before = tabOf().style.background;
    fireEvent.click(screen.getByTestId('tray-tab-page-chapter-tab'));
    fireEvent.click(screen.getByTestId('chapter-tab-colour-oxblood'));
    fireEvent.click(screen.getByTestId('chapter-tab-divider-flag'));
    expect(tabOf().style.background).toContain('--book-tab-oxblood');
    expect(tabOf().dataset.divider).toBe('flag');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(tabOf().dataset.divider).toBe('index');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(tabOf().style.background).toBe(before);
  });

  it('the Markers tab taps in a sticky on the page, selects it, and its own tab leads with tints', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-page-markers'));
    expect(screen.queryByTestId('marker-sticky')).toBeNull();
    fireEvent.click(screen.getByTestId('marker-tile-sticky'));
    const stickyNode = await screen.findByTestId('marker-sticky');
    expect(stickyNode).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('tray-tab-page-marker')).toHaveAccessibleName('Sticky note');
    expect(screen.getAllByRole('tab')[0]).toBe(screen.getByTestId('tray-tab-page-marker'));
    fireEvent.click(screen.getByTestId('marker-tint-rose'));
    expect(screen.getByTestId('marker-sticky').innerHTML).toContain('--book-sticky-rose');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.getByTestId('marker-sticky').innerHTML).toContain('--book-sticky-butter');
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.queryByTestId('marker-sticky')).toBeNull();
  });

  it('Delete removes the selected marker in one undoable step, and a typed Delete in the label field does not', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-page-markers'));
    fireEvent.click(screen.getByTestId('marker-tile-tab'));
    const label = await screen.findByTestId('marker-label');
    label.focus();
    fireEvent.keyDown(label, { key: 'Delete' });
    expect(screen.getByTestId('marker-tab')).toBeInTheDocument();
    (label as HTMLInputElement).blur();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await waitFor(() => expect(screen.queryByTestId('marker-tab')).toBeNull());
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.getByTestId('marker-tab')).toBeInTheDocument();
  });

  it('a press on the selected sticky opens its text in place, one on an unselected sticky only selects it; the text is saved on blur, cut at 280, and undone as one step', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-page-markers'));
    fireEvent.click(screen.getByTestId('marker-tile-sticky'));
    const sticky = await screen.findByTestId('marker-sticky');
    expect(sticky).toHaveTextContent('Write a note');
    const stage = sticky.closest('[data-testid="marker-layer"]')!.parentElement!;
    const press = () => {
      fireEvent.pointerDown(sticky, { pointerId: 1, button: 0, clientX: 50, clientY: 50, pointerType: 'mouse' });
      fireEvent.pointerUp(stage, { pointerId: 1, button: 0, clientX: 50, clientY: 50, pointerType: 'mouse' });
    };
    fireEvent.keyDown(document.body, { key: 'Escape' });
    press();
    expect(screen.queryByTestId('marker-sticky-text')).toBeNull();
    press();
    const field = await screen.findByTestId('marker-sticky-text');
    field.textContent = 'x'.repeat(300);
    fireEvent.input(field);
    fireEvent.blur(field);
    await waitFor(() => expect(screen.queryByTestId('marker-sticky-text')).toBeNull());
    expect(screen.getByTestId('marker-sticky').textContent).toBe('x'.repeat(280));
    fireEvent.click(screen.getByTestId('design-undo'));
    expect(screen.getByTestId('marker-sticky').textContent).toBe('Write a note');
  });

  it('Enter on a focused tray button stays with the button while a sticky is selected', async () => {
    await mounted();
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-page-markers'));
    fireEvent.click(screen.getByTestId('marker-tile-sticky'));
    const tint = await screen.findByTestId('marker-tint-rose');
    tint.focus();
    expect(fireEvent.keyDown(tint, { key: 'Enter' })).toBe(true);
    expect(screen.queryByTestId('marker-sticky-text')).toBeNull();
    const sticky = screen.getByTestId('marker-sticky');
    sticky.focus();
    expect(fireEvent.keyDown(sticky, { key: 'Enter' })).toBe(false);
    expect(await screen.findByTestId('marker-sticky-text')).toBeInTheDocument();
  });

  it('turning the page lets go of the selected marker, so Delete cannot remove it unseen', async () => {
    await mounted({}, 'book-element-photo-1', true);
    await enterDesign();
    fireEvent.click(await screen.findByTestId('tray-tab-page-markers'));
    fireEvent.click(screen.getByTestId('marker-tile-sticky'));
    await screen.findByTestId('marker-sticky');
    fireEvent.click(screen.getByTestId('contents-tab'));
    await waitFor(() => expect(document.querySelector('[data-marker-slot][data-marker-open] [data-testid="marker-sticky"]')).toBeNull(), { timeout: 3000 });
    expect(screen.queryByTestId('tray-tab-page-marker')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    fireEvent.click(screen.getByTestId('chapter-tab'));
    expect(await screen.findByTestId('marker-sticky', {}, { timeout: 3000 })).not.toHaveAttribute('data-selected', 'true');
  });

  it('Delete leaves a selected page item alone once its page is turned away', async () => {
    await mounted({}, 'book-element-photo-1', true);
    await enterDesign();
    const item = screen.getByTestId('book-element-photo-1');
    fireEvent.pointerDown(item, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerUp(item, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200 });
    await screen.findByTestId('selection-thread');
    fireEvent.click(screen.getByTestId('contents-tab'));
    await waitFor(() => expect(screen.queryByTestId('book-element-photo-1')).toBeNull(), { timeout: 3000 });
    fireEvent.keyDown(document.body, { key: 'Delete' });
    fireEvent.click(screen.getByTestId('chapter-tab'));
    expect(await screen.findByTestId('book-element-photo-1', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('the tray only exists while designing', async () => {
    await mounted();
    expect(screen.queryByTestId('tray')).toBeNull();
    await enterDesign();
    expect(await screen.findByTestId('tray')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('read-toggle'));
    await waitFor(() => expect(screen.queryByTestId('tray')).toBeNull());
  });

  it('tap on note adds it into the first free note slot', async () => {
    const layoutPage = page('d0', 'day', { dayId: DAY0, dayNumber: 1, layoutId: 'photo-note.v1' }, [{ ...photo, slotId: 'p1', x: 10, y: 14, w: 80, h: 46 } as JournalElement]);
    await mounted({ pages: [page('op', 'opener'), layoutPage] });
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-note'));
    const slot = findLayout('photo-note.v1')!.slots.find((s) => s.id === 'n1')!;
    await waitFor(() => expect(elementNodes()).toHaveLength(2));
    const added = screen.getAllByTestId(/^book-element-/).find((n) => n.getAttribute('data-testid') !== 'book-element-photo-1')!;
    expect(added.style.left).toBe(`${slot.x}%`);
    expect(added.style.top).toBe(`${slot.y}%`);
    expect(added.style.width).toBe(`${slot.w}%`);
  });

  it('a tapped item is undone in one step', async () => {
    await mounted();
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-quote'));
    await waitFor(() => expect(elementNodes()).toHaveLength(4));
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(elementNodes()).toHaveLength(3));
  });

  it('map item is disabled when the chapter already has a map', async () => {
    const withMap = page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo, el({ id: 'map-1', type: 'map', dayId: DAY0, x: 5, y: 5, w: 40, h: 25, style: 'taped' })]);
    await mounted({ pages: [page('op', 'opener'), withMap] });
    await enterDesign();
    openTab('trip');
    const map = await screen.findByTestId('tray-item-map');
    expect(map).toHaveAttribute('aria-disabled', 'true');
    expect(map).toHaveAttribute('title', 'This chapter already has a map');
    const before = elementNodes().length;
    fireEvent.click(map);
    expect(elementNodes()).toHaveLength(before);
  });

  it('a stamp is offered per country and disabled once used or while the country is locked', async () => {
    const stamped = page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo, el({ id: 'stamp-1', type: 'stamp', countryCode: 'PT', x: 60, y: 5, w: 25, h: 18 })]);
    await mounted({
      pages: [page('op', 'opener'), stamped],
      trip: { countries: [{ code: 'PT', state: 'Scratched', isFirstVisit: true }, { code: 'ES', state: 'Planned', isFirstVisit: true }, { code: 'FR', state: 'UnderFoil', isFirstVisit: true }] },
    });
    await enterDesign();
    openTab('trip');
    expect(await screen.findByTestId('tray-item-stamp-PT')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('tray-item-stamp-PT')).toHaveAttribute('title', 'PT already has a stamp');
    expect(screen.getByTestId('tray-item-stamp-ES')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('tray-item-stamp-ES')).toHaveAttribute('title', 'ES is not unlocked yet');
    expect(screen.getByTestId('tray-item-stamp-FR')).not.toHaveAttribute('aria-disabled');
  });

  it('applying a layout on a page with content keeps leftovers and undo restores the page', async () => {
    await mounted();
    await enterDesign();
    const photoNode = () => screen.getByTestId('book-element-photo-1');
    expect(photoNode().style.left).toBe('10%');
    fireEvent.click(await screen.findByTestId('layout-photo-note.v1'));
    const slots = findLayout('photo-note.v1')!.slots;
    await waitFor(() => expect(photoNode().style.left).toBe(`${slots.find((s) => s.id === 'p1')!.x}%`));
    expect(screen.getByTestId('book-element-note-1').style.top).toBe(`${slots.find((s) => s.id === 'n1')!.y}%`);
    expect(screen.getByTestId('book-element-sticker-1').style.left).toBe('70%');
    expect(elementNodes()).toEqual(expect.arrayContaining(['photo-1', 'note-1', 'sticker-1']));
    expect(screen.getByTestId('layout-photo-note.v1')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(photoNode().style.left).toBe('10%'));
    expect(screen.getByTestId('book-element-note-1').style.top).toBe('75%');
    expect(screen.getByTestId('layout-photo-note.v1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('assist mode marks suggested layouts for the page', async () => {
    await mounted({
      fillMode: 'assist',
      pages: [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo])],
      trip: { stops: [{ stopId: 's1', dayId: DAY0, dayNumber: 1, title: 'Tram 28', countryCode: 'PT', latitude: 38.7, longitude: -9.1 }] },
    });
    await enterDesign();
    const marked = (await screen.findAllByTestId(/^layout-/)).filter((n) => n.getAttribute('data-suggested') === 'true').map((n) => n.getAttribute('data-testid'));
    expect(marked).toEqual(['layout-map-stops.v1', 'layout-diary.v1']);
  });

  it('in autopilot mode no layout is marked as suggested', async () => {
    await mounted({ fillMode: 'autopilot' });
    await enterDesign();
    const all = await screen.findAllByTestId(/^layout-/);
    expect(all.some((n) => n.hasAttribute('data-suggested'))).toBe(false);
  });
});

describe('photos from the tray', () => {
  afterEach(() => vi.clearAllMocks());
  const images = [
    { id: 'att-1', label: 'one', dayId: DAY0 },
    { id: 'att-2', label: 'two', dayId: DAY0 },
    { id: 'att-3', label: 'elsewhere', dayId: DAY1 },
  ];
  const photoSrc = (id: string) => screen.getByTestId(`book-element-${id}`).querySelector('img')?.getAttribute('src') ?? '';

  it('the Photo item opens this day’s photos and adds the one chosen', async () => {
    await mounted({ trip: { images } });
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-photo'));
    expect(await screen.findByTestId('photo-choice-att-2')).toBeInTheDocument();
    expect(screen.queryByTestId('photo-choice-att-3')).toBeNull();
    fireEvent.click(screen.getByTestId('photo-choice-att-2'));
    fireEvent.click(await screen.findByTestId('fit-done'));
    await waitFor(() => expect(elementNodes()).toHaveLength(4));
    expect(screen.queryByTestId('photo-choice-att-2')).toBeNull();
    const added = elementNodes().find((id) => !['photo-1', 'note-1', 'sticker-1'].includes(id))!;
    expect(photoSrc(added)).toContain('att-2');
  });

  it('Replace on a photo swaps the attachment through history', async () => {
    await mounted({ trip: { images } });
    await enterDesign();
    const node = screen.getByTestId('book-element-photo-1');
    fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerUp(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200 });
    fireEvent.click(await screen.findByTestId('item-replace-photo'));
    const before = node.getAttribute('style');
    fireEvent.click(await screen.findByTestId('photo-choice-att-2'));
    fireEvent.click(await screen.findByTestId('fit-done'));
    await waitFor(() => expect(photoSrc('photo-1')).toContain('att-2'));
    expect(screen.getByTestId('book-element-photo-1').getAttribute('style')).toBe(before);
    expect(elementNodes()).toHaveLength(3);
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(photoSrc('photo-1')).toContain('att-1'));
  });

  it('only photos offer Replace', async () => {
    await mounted({ trip: { images } });
    await enterDesign();
    const node = screen.getByTestId('book-element-sticker-1');
    fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerUp(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200 });
    await screen.findByTestId('item-tag');
    expect(screen.queryByTestId('item-replace-photo')).toBeNull();
  });
});

describe('quick add', () => {
  afterEach(() => vi.clearAllMocks());

  it("quick add note lands on today's page without entering design mode", async () => {
    mocks.save.mockImplementation(async (_trip: string, body: { documentJson: string }) => ({
      ...journalResponse({}).trips[0].activeChapter,
      documentJson: body.documentJson,
      revision: 2,
    }));
    await mounted({ pages: [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo]), page('d1', 'day', { dayId: DAY1, dayNumber: 2 })] });

    fireEvent.click(await screen.findByTestId('quick-add-open'));
    expect(await screen.findByText('Today, Mon, Jun 15')).toBeInTheDocument();
    expect(screen.getByText('Harbour')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('quick-add-note'));
    fireEvent.change(screen.getByTestId('quick-add-text'), { target: { value: 'Pastel de nata at the harbour' } });
    fireEvent.click(screen.getByTestId('quick-add-submit'));

    expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('tray')).toBeNull();
    await waitFor(() => expect(mocks.save).toHaveBeenCalled(), { timeout: 4000 });
    const saved = JSON.parse(mocks.save.mock.calls[0][1].documentJson) as JournalDocumentV2;
    const today = saved.pages.find((p) => p.id === 'd1')!;
    expect(today.elements).toHaveLength(1);
    expect(today.elements[0]).toMatchObject({ type: 'note', text: 'Pastel de nata at the harbour' });
    expect(today.arrangedBy).toBe('user');
    expect(saved.pages.find((p) => p.id === 'd0')!.elements).toHaveLength(1);
  });
});

describe('save problems and the notepad while designing', () => {
  afterEach(() => vi.clearAllMocks());
  const twoDays = () => [page('op', 'opener'), page('d0', 'day', { dayId: DAY0, dayNumber: 1 }, [photo]), page('d1', 'day', { dayId: DAY1, dayNumber: 2 })];
  const latest = (): JournalChapterDto => ({ ...journalResponse({}).trips[0].activeChapter!, documentJson: JSON.stringify({ version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages: [page('op', 'opener')] }), revision: 9 });

  it('a rejected save while designing offers the other version or this one, and keeps the local edit until one is picked', async () => {
    mocks.save.mockRejectedValue(new ApiError(409, 'conflict', undefined, { latestChapter: latest() }));
    await mounted({ pages: twoDays() });
    await enterDesign();
    expect(screen.queryByTestId('sync-bar')).toBeNull();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-quote'));
    await waitFor(() => expect(elementNodes()).toHaveLength(2));

    fireEvent.click(await screen.findByTestId('sync-bar', undefined, { timeout: 4000 }));
    expect(await screen.findByTestId('sync-conflict')).toBeInTheDocument();
    expect(screen.getByTestId('sync-load-latest')).toBeEnabled();
    expect(screen.getByTestId('sync-overwrite')).toBeEnabled();
    expect(elementNodes()).toHaveLength(2);

    mocks.save.mockImplementation(async (_trip: string, body: { documentJson: string }) => ({ ...latest(), documentJson: body.documentJson, revision: 10 }));
    fireEvent.click(screen.getByTestId('sync-overwrite'));
    await waitFor(() => expect(screen.queryByTestId('sync-bar')).toBeNull());
    expect(elementNodes()).toHaveLength(2);
  });

  it('loading the latest version replaces the local edit only when picked', async () => {
    mocks.save.mockRejectedValue(new ApiError(409, 'conflict', undefined, { latestChapter: latest() }));
    await mounted({ pages: twoDays() });
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-quote'));
    fireEvent.click(await screen.findByTestId('sync-bar', undefined, { timeout: 4000 }));
    fireEvent.click(await screen.findByTestId('sync-load-latest'));
    await waitFor(() => expect(screen.queryByTestId('sync-bar')).toBeNull());
    expect(screen.queryByTestId('book-element-photo-1')).toBeNull();
  });

  it('a failed save that is not a conflict is shown in read mode too', async () => {
    mocks.save.mockRejectedValue(new Error('offline'));
    await mounted({ pages: twoDays() });
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-quote'));
    await screen.findByTestId('sync-bar', undefined, { timeout: 4000 });
    fireEvent.click(screen.getByTestId('read-toggle'));
    fireEvent.click(await screen.findByTestId('sync-bar'));
    expect(await screen.findByTestId('sync-error')).toBeInTheDocument();
  });

  it('the quick add is in the header while reading only, and the desk holds no notepad', async () => {
    await mounted({ pages: twoDays() }, 'book-element-photo-1', true);
    expect(await screen.findByTestId('quick-add-open')).toBeInTheDocument();
    expect(screen.queryByTestId('quick-add-pad')).toBeNull();
    await enterDesign();
    expect(screen.queryByTestId('quick-add-open')).toBeNull();
    fireEvent.click(screen.getByTestId('read-toggle'));
    expect(await screen.findByTestId('quick-add-open')).toBeInTheDocument();
  });
});

describe('the tray on leaves without a page', () => {
  afterEach(() => vi.clearAllMocks());

  it('stays mounted when the contents leaf comes on screen and then offers the book\'s own items only', async () => {
    await mounted();
    await enterDesign();
    const tray = await screen.findByTestId('tray');
    fireEvent.click(screen.getAllByLabelText('Previous pages')[0]);
    await waitFor(() => expect(screen.queryByTestId('book-element-photo-1')).toBeNull());
    expect(screen.getByTestId('tray')).toBe(tray);
    expect(screen.queryByTestId('tray-tab-layouts')).toBeNull();
    openTab('memories');
    expect(screen.queryByTestId('tray-item-note')).toBeNull();
    expect(screen.getByTestId('tray-item-photo')).toHaveAttribute('data-tray-item', 'photo');
    expect(screen.queryAllByTestId(/^book-element-/)).toHaveLength(0);
  });
});

describe('Tray component', () => {
  const trip = { tripId: TRIP, title: 'T', countries: [], stops: [], images: [], days: [{ dayId: DAY0, dayNumber: 3, kind: 'Day', date: '2026-06-14', title: 'x', isUpcoming: false }] } as unknown as JournalTripDto;
  const chapterOf = (fillMode: FillMode, pages: JournalPageDocV2[]): JournalDocumentV2 => ({ version: 2, fillMode, generatedDayKeys: [], removedDayKeys: [], pages });
  const withLayout = page('a', 'day', { dayId: DAY0, dayNumber: 3, layoutId: 'big-photo.v1' });
  const noLayout = page('b', 'day', { dayId: DAY1, dayNumber: 4, layoutId: null });
  const props = (pageDoc: JournalPageDocV2, fillMode: FillMode): TrayProps => ({
    page: pageDoc,
    chapter: chapterOf(fillMode, [withLayout, noLayout]),
    trip,
    variant: 'desk',
    onAdd: vi.fn(),
    onApplyLayout: vi.fn(),
  });

  it('manual mode opens the Layouts tab for a page without a layout', () => {
    const { rerender } = render(<Tray {...props(withLayout, 'manual')} />);
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    expect(screen.getByTestId('tray-tab-memories')).toHaveAttribute('aria-selected', 'true');

    rerender(<Tray {...props(noLayout, 'manual')} />);
    expect(screen.getByTestId('tray-tab-layouts')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tray-tab-layouts')).toHaveAccessibleName('Layouts for Day 4');
  });

  it('autopilot keeps the tab the user chose when the page has no layout', () => {
    const { rerender } = render(<Tray {...props(withLayout, 'autopilot')} />);
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    rerender(<Tray {...props(noLayout, 'autopilot')} />);
    expect(screen.getByTestId('tray-tab-memories')).toHaveAttribute('aria-selected', 'true');
  });

  it('the phone variant is a bottom sheet with one row of tiles, pulled up by its handle to the full group', () => {
    render(<Tray {...props(withLayout, 'manual')} variant="sheet" />);
    fireEvent.click(screen.getByTestId('tray-tab-decor'));
    const tray = screen.getByTestId('tray');
    expect(tray).toHaveAttribute('data-variant', 'sheet');
    expect(tray.style.paddingBottom).toBe('var(--safe-bottom)');
    const panel = screen.getByTestId('tray-panel');
    const handle = screen.getByTestId('tray-handle');
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(panel.className).not.toContain('flex-wrap');

    fireEvent.click(handle);
    expect(handle).toHaveAttribute('aria-expanded', 'true');
    expect(panel.className).toContain('flex-wrap');
    expect(tray.style.maxHeight).toBe('40dvh');
    expect(screen.getAllByRole('tab')).toHaveLength(4);

    fireEvent.click(handle);
    expect(panel.className).not.toContain('flex-wrap');
  });

  it('the landscape variant is a full-height side sheet: tabs scroll along, the group wraps and scrolls down, no handle', () => {
    render(<Tray {...props(withLayout, 'manual')} variant="side" />);
    fireEvent.click(screen.getByTestId('tray-tab-decor'));
    expect(screen.getByTestId('tray')).toHaveAttribute('data-variant', 'side');
    expect(screen.queryByTestId('tray-handle')).toBeNull();
    const panel = screen.getByTestId('tray-panel');
    expect(panel.className).toContain('flex-wrap');
    expect(panel.className).toContain('overflow-y-auto');
    expect(screen.getByRole('tablist').className).toContain('overflow-x-auto');
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('dragging the handle up pulls the sheet up and dragging it down puts it back', () => {
    render(<Tray {...props(withLayout, 'manual')} variant="sheet" />);
    const handle = screen.getByTestId('tray-handle');
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientY: from });
      fireEvent.pointerUp(handle, { pointerId: 1, clientY: to });
      fireEvent.click(handle);
    };
    drag(600, 540);
    expect(handle).toHaveAttribute('aria-expanded', 'true');
    drag(540, 600);
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    drag(600, 596);
    expect(handle).toHaveAttribute('aria-expanded', 'true');
  });

  it('the group tabs rove with the arrow keys, Home and End', () => {
    render(<Tray {...props(withLayout, 'manual')} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveFocus();
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '0', '-1', '-1']);
    fireEvent.keyDown(tabs[1], { key: 'End' });
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tabs[3], { key: 'ArrowRight' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(tabs[3]).toHaveFocus();
    fireEvent.keyDown(tabs[3], { key: 'Home' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tray-panel')).toHaveAttribute('aria-labelledby', 'tray-tab-layouts');
  });

  it('marks the page’s layout as selected and lists it first', () => {
    render(<Tray {...props(withLayout, 'manual')} />);
    const layouts = screen.getAllByTestId(/^layout-/);
    expect(layouts[0]).toHaveAttribute('data-testid', 'layout-big-photo.v1');
    expect(layouts[0]).toHaveAttribute('aria-pressed', 'true');
    expect(layouts.filter((l) => l.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(layouts[1]).toHaveAttribute('data-testid', 'layout-blank.v1');
  });

  it('a page without a layout marks none and keeps the catalog order', () => {
    render(<Tray {...props(noLayout, 'manual')} />);
    const layouts = screen.getAllByTestId(/^layout-/);
    expect(layouts[0]).toHaveAttribute('data-testid', 'layout-blank.v1');
    expect(layouts.some((l) => l.getAttribute('aria-pressed') === 'true')).toBe(false);
  });

  it('labels wrap to two lines instead of cutting at one, and every tab keeps its icon on the phone', () => {
    render(<Tray {...props(withLayout, 'manual')} variant="sheet" />);
    for (const tab of screen.getAllByRole('tab')) expect(tab.querySelector('svg')?.getAttribute('class') ?? '').not.toContain('hidden');
    expect(screen.getByTestId('layout-photo-note.v1').querySelector('[data-slot="label"]')?.className).toContain('line-clamp-2');
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    expect(screen.getByTestId('tray-item-photo-strip').querySelector('[data-slot="label"]')?.className).toContain('line-clamp-2');
  });

  it('idle switches every item and layout off without unmounting', () => {
    const { rerender } = render(<Tray {...props(withLayout, 'manual')} />);
    const onApply = vi.fn();
    rerender(<Tray {...props(withLayout, 'manual')} idle onApplyLayout={onApply} />);
    fireEvent.click(screen.getByTestId('layout-blank.v1'));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('layout-blank.v1')).toHaveAttribute('aria-disabled', 'true');
  });

  it('a page that is full disables every item with the reason', () => {
    const full = page('c', 'custom', {}, Array.from({ length: 40 }, (_, i) => el({ id: `e${i}`, type: 'divider', x: 1, y: 1, w: 5, h: 2 })));
    render(<Tray {...props(full, 'manual')} />);
    fireEvent.click(screen.getByTestId('tray-tab-memories'));
    const note = screen.getByTestId('tray-item-note');
    expect(note).toHaveAttribute('aria-disabled', 'true');
    expect(note).toHaveAttribute('title', 'This page is full');
  });
});

describe('element tab', () => {
  afterEach(() => vi.clearAllMocks());
  const press = (id: string) => {
    const node = screen.getByTestId(`book-element-${id}`);
    fireEvent.pointerDown(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200, button: 0 });
    fireEvent.pointerUp(node, { pointerId: 1, pointerType: 'mouse', clientX: 200, clientY: 200 });
  };
  const tabIds = () => screen.getAllByRole('tab').map((t) => t.getAttribute('data-testid'));
  const selectedTab = () => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')?.getAttribute('data-testid');

  it('pressing a note adds the element tab first and makes it active', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    const tab = await screen.findByTestId('tray-tab-element');
    expect(tabIds()).toEqual(['tray-tab-element', 'tray-tab-layouts', 'tray-tab-trip', 'tray-tab-memories', 'tray-tab-decor', 'tray-tab-page-markers', 'tray-tab-page-chapter-tab']);
    expect(tab).toHaveAccessibleName('Note');
    expect(selectedTab()).toBe('tray-tab-element');
    expect(screen.getByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true');
  });

  it('a style change is one undoable history step', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    fireEvent.click(await screen.findByTestId('option-variant-sticky'));
    await waitFor(() => expect(screen.getByTestId('option-variant-sticky')).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByTestId('design-undo'));
    await waitFor(() => expect(screen.getByTestId('option-variant-lined')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('design-undo')).toBeDisabled();
  });

  it('deselecting removes the tab and returns to the previous group tab', async () => {
    await mounted();
    await enterDesign();
    openTab('memories');
    press('note-1');
    await screen.findByTestId('tray-tab-element');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('tray-tab-element')).toBeNull());
    expect(selectedTab()).toBe('tray-tab-memories');
  });

  it('adding from the tray shows the element tab but keeps the group tab', async () => {
    await mounted();
    await enterDesign();
    openTab('memories');
    fireEvent.click(await screen.findByTestId('tray-item-quote'));
    await screen.findByTestId('tray-tab-element');
    expect(selectedTab()).toBe('tray-tab-memories');
    expect(screen.getByTestId('tray-item-quote')).toBeInTheDocument();
  });

  it('a group tab keeps the element tab inactive; pressing an element activates it again', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    await screen.findByTestId('tray-tab-element');
    openTab('decor');
    expect(selectedTab()).toBe('tray-tab-decor');
    expect(screen.getByTestId('tray-tab-element')).toBeInTheDocument();
    press('photo-1');
    await waitFor(() => expect(selectedTab()).toBe('tray-tab-element'));
    expect(screen.getByTestId('option-frame-polaroid')).toBeInTheDocument();
  });

  it('the Layouts request still wins and arrow keys rove through the element tab', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    const first = await screen.findByTestId('tray-tab-element');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(selectedTab()).toBe('tray-tab-layouts');
    fireEvent.keyDown(screen.getByTestId('tray-tab-layouts'), { key: 'ArrowLeft' });
    expect(selectedTab()).toBe('tray-tab-element');
  });

  it('an element without style options gets no tab', async () => {
    await mounted();
    await enterDesign();
    press('sticker-1');
    await screen.findByTestId('item-tag');
    expect(screen.queryByTestId('tray-tab-element')).toBeNull();
  });

  it('the tag no longer carries a style button', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    await screen.findByTestId('item-tag');
    expect(screen.queryByTestId('item-style')).toBeNull();
    expect(screen.queryByTestId('item-style-popover')).toBeNull();
  });

  it('swatches, picture tiles and chips follow the group data', async () => {
    await mounted();
    await enterDesign();
    press('note-1');
    fireEvent.click(await screen.findByTestId('option-variant-sticky'));
    expect(await screen.findByTestId('option-stickyColor-yellow')).toHaveAttribute('data-presentation', 'swatch');
    expect(screen.getByTestId('option-variant-sticky')).toHaveAttribute('data-presentation', 'tile');
    expect(screen.getByTestId('option-fontFamily-serif')).toHaveAttribute('data-presentation', 'chip');
  });
});
