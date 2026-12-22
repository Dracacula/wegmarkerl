import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { SharedJournalCoverDto, SharedJournalDto } from '@/lib/types';
import type { JournalElement, JournalPageDocV2 } from './domain/chapterDocument';
import { SharedJournalBook } from './SharedJournalBook';

vi.mock('@/components/atlas/countriesData', () => ({
  loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null,
}));
vi.mock('./render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const TOKEN = 'share-token-1';
const DAY_0 = '00000000-0000-4000-8000-0000000000a2';
const DAY_1 = '00000000-0000-4000-8000-0000000000a3';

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

const stamp = (countryCode: string | null) =>
  ({ id: 'stamp-1', type: 'stamp', countryCode, x: 10, y: 10, w: 20, h: 20, rotation: 0, zIndex: 1 }) as JournalElement;

function page(id: string, kind: JournalPageDocV2['kind'], dayId?: string, elements: JournalElement[] = []) {
  return { id, kind, ...(dayId ? { dayId, dayNumber: 1 } : {}), arrangedBy: 'auto', elements } as JournalPageDocV2;
}

const cover = (extra: Partial<SharedJournalCoverDto> = {}): SharedJournalCoverDto => ({
  title: 'Lisbon notes',
  nameLine: 'Lena',
  linen: 'navy',
  foil: 'brass',
  emblem: 'compass',
  front: 'photo',
  photoAttachmentId: null,
  ...extra,
});

function journal(extra: Partial<SharedJournalDto> = {}, pages?: JournalPageDocV2[]): SharedJournalDto {
  const chapter = pages ?? [page('op', 'opener'), page('d0', 'day', DAY_0, [photo]), page('d1', 'day', DAY_1)];
  return {
    tripId: 'trip-1',
    title: 'Lisbon',
    startDate: '2026-06-10',
    endDate: '2026-06-12',
    isActive: false,
    currentDayNumber: null,
    days: [
      { dayId: DAY_0, dayNumber: 1, kind: 'Day', date: '2026-06-10', title: 'Arrival', isUpcoming: false },
      { dayId: DAY_1, dayNumber: 2, kind: 'Day', date: '2026-06-11', title: 'Alfama', isUpcoming: false },
    ],
    countries: [{ code: 'PT', state: 'Scratched' }],
    stops: [],
    images: [{ id: 'att-1', label: 'Tram', dayId: DAY_0 }],
    schemaVersion: 2,
    documentJson: JSON.stringify({ version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], pages: chapter }),
    cover: cover(),
    today: '2026-06-20',
    beginsOn: null,
    markers: [],
    ...extra,
  } as SharedJournalDto;
}

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('min-width: 1024px') ? desktop : query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const open = (dto: SharedJournalDto) => render(<SharedJournalBook journal={dto} shareToken={TOKEN} />);
const kinds = () => screen.queryAllByTestId('book-page').map((node) => node.getAttribute('data-page-kind'));

const sticky = (id: string, pageId: string) => ({ id, kind: 'sticky' as const, pageId, edge: null, offset: null, colour: null, text: `note ${id}`, x: 10, y: 10, w: 20, rotation: 0, tint: 'butter', design: null, header: null, title: null });

async function openBook() {
  fireEvent.click(screen.getAllByRole('button', { name: /next pages?/i })[0]);
  await waitFor(() => expect(screen.queryByTestId('book-cover')).toBeNull());
}

describe('SharedJournalBook', () => {
  beforeAll(() => setAppLocale('en'));
  beforeEach(() => setViewport(true));
  afterEach(() => vi.useRealTimers());

  it('renders cover then chapter pages only', async () => {
    open(journal());
    expect(screen.getByTestId('book-cover')).toBeInTheDocument();
    expect(kinds()).toEqual([]);

    await openBook();
    expect(kinds()).toEqual(['opener', 'day']);
    expect(screen.queryByTestId('book-contents')).toBeNull();
    expect(screen.queryByTestId('book-endpaper')).toBeNull();
  });

  it('draws a sticky only on its shared page and keeps it inert', async () => {
    open(journal({ tripId: '00000000-0000-4000-8000-0000000000b1', markers: [sticky('here', 'op'), sticky('gone', 'deleted-page')] }));
    await openBook();
    const layer = screen.getByTestId('marker-layer');
    expect(within(layer).getByText('note here')).toBeTruthy();
    expect(within(layer).queryByText('note gone')).toBeNull();
    expect(within(layer).queryAllByRole('button')).toHaveLength(0);
  });

  it('lets a sticky peek out of the closed cover, from the markers it was given', async () => {
    open(journal({ tripId: '00000000-0000-4000-8000-0000000000b1', markers: [{ ...sticky('here', 'op'), x: -8 }] }));
    fireEvent.click(await screen.findByTestId('marker-press'));
    await waitFor(() => expect(kinds()).toEqual(['opener', 'day']));
  });

  it('shows begins-on line when beginsOn is set', async () => {
    const dto = journal({ beginsOn: '2026-09-01' }, [page('op', 'opener')]);
    open(dto);
    await openBook();
    expect(screen.getByTestId('book-begins-on')).toHaveTextContent(/This journal begins on .*September.*2026/);
  });

  it('words the begins-on line and its date in German for a German viewer', async () => {
    setAppLocale('de');
    try {
      open(journal({ beginsOn: '2026-09-01' }, [page('op', 'opener')]));
      fireEvent.click(screen.getAllByRole('button', { name: /nächste seiten?/i })[0]);
      await waitFor(() => expect(screen.queryByTestId('book-cover')).toBeNull());
      expect(screen.getByTestId('book-begins-on')).toHaveTextContent('Dieses Reisetagebuch beginnt am 1. September 2026');
    } finally {
      setAppLocale('en');
    }
  });

  it('has no begins-on line when beginsOn is null', async () => {
    open(journal());
    await openBook();
    expect(screen.queryByTestId('book-begins-on')).toBeNull();
  });

  it.each([true, false])('has no design toggle or tray (desktop %s)', async (desktop) => {
    setViewport(desktop);
    open(journal());
    await openBook();
    for (const id of ['design-toggle', 'read-toggle', 'tray', 'quick-add', 'page-sheet-contents']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /design/i })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('the phone viewer gets the page counter; its sheet lists the pages and offers no editing', async () => {
    setViewport(false);
    open(journal({}, [page('op', 'opener'), page('d0', 'day')]));
    fireEvent.click(screen.getByTestId('book-cover'));
    const counter = await screen.findByTestId('page-counter');
    fireEvent.click(counter);
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getAllByTestId('page-rail-item').length).toBeGreaterThan(0);
    for (const id of ['add-page-sheet', 'page-move-later', 'page-delete', 'page-sheet-chapters']) expect(sheet.queryByTestId(id)).toBeNull();
    expect(screen.queryByTestId('page-strip')).toBeNull();
  });

  it('a photo front without a photo shows the name line, no plate and no empty window', () => {
    open(journal({ cover: cover({ front: 'photo', photoAttachmentId: null, nameLine: 'Mara' }) }));
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
    expect(screen.getByTestId('book-cover-name')).toHaveTextContent('Mara');
    expect(screen.getByTestId('book-cover-title')).toHaveTextContent('Lisbon notes');
  });

  it.each(['label', 'photo'])('a %s front without a name line draws no empty plate', (front) => {
    open(journal({ cover: cover({ front, nameLine: null, photoAttachmentId: null }) }));
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
  });

  it('cover photo comes through the share token', () => {
    open(journal({ cover: cover({ photoAttachmentId: 'att-1' }) }));
    const window = screen.getByTestId('book-cover-window');
    expect(within(window).getByRole('img')).toHaveAttribute('src', `/api/shares/${TOKEN}/attachments/att-1?size=page`);
  });

  it('the cover photo shows the crop and the book the foil its owner chose', () => {
    open(journal({ cover: cover({ foil: 'silver', photoAttachmentId: 'att-1', photoFit: { x: 0.5, y: 0.5, zoom: 2 } }) }));
    expect(within(screen.getByTestId('book-cover-window')).getByRole('img')).toHaveStyle({ width: '200%' });
    expect(document.documentElement.dataset.bookFoil).toBe('silver');
  });

  it('a missing cover falls back to the catalog defaults and the trip title', () => {
    open(journal({ cover: null }));
    expect(screen.getByTestId('book-cover-title')).toHaveTextContent('Lisbon');
    expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-front', 'photo');
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
  });

  it('opens a chapter photo in the lightbox through the share token, with no Atlas link', async () => {
    open(journal({}, [page('op', 'opener', undefined, [stamp('PT')]), page('d0', 'day', DAY_0, [photo])]));
    await openBook();
    expect(within(screen.getByTestId('book-stamp-ink-PT')).queryByRole('button')).toBeNull();

    fireEvent.click(within(screen.getByTestId('book-photo-photo-1')).getByRole('button'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', `/api/shares/${TOKEN}/attachments/att-1`);
  });

  it('draws a stamp with no country code as a blank plate, never a fallback country', async () => {
    open(journal({}, [page('op', 'opener', undefined, [stamp(null)])]));
    await openBook();
    expect(screen.getByTestId('book-stamp-blank')).toBeInTheDocument();
    expect(screen.queryByTestId(/book-stamp-(ink|foil)-/)).toBeNull();
  });

  describe('today comes from the server, not the browser clock', () => {
    const upcomingOf = () => screen.getAllByTestId('book-page').find((node) => node.getAttribute('data-page-kind') === 'day')!.getAttribute('data-upcoming');

    it('a day after journal.today is upcoming while the browser clock is past it', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-30T12:00:00Z') });
      open(journal({ today: '2026-06-05' }));
      await openBook();
      expect(upcomingOf()).toBe('true');
    });

    it('a day before journal.today is not upcoming while the browser clock is before it', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-01T12:00:00Z') });
      open(journal({ today: '2026-06-20' }));
      await openBook();
      expect(upcomingOf()).toBe('false');
    });
  });
});
