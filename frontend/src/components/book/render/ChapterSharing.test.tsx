import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalChapterStateDto, JournalResponseDto, JournalTripDto, TripRole } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import { JournalBook } from '../JournalBook';
import { headerHost } from './headerHost.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), save: vi.fn(), membership: vi.fn(), settings: vi.fn(), list: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: mocks.save, updateJournalMembership: mocks.membership, updateJournalSettings: mocks.settings },
      shares: { ...actual.api.shares, listJournal: mocks.list },
    },
  };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('./mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const TRIP = '00000000-0000-4000-8000-0000000000c1';
const DAY0 = '00000000-0000-4000-8000-0000000000c2';
const TODAY = '2026-06-15';
const DOC = JSON.stringify({ version: 2, fillMode: 'assist', generatedDayKeys: [], removedDayKeys: [], pages: [
  { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [] },
  { id: 'd0', kind: 'day', dayId: DAY0, dayNumber: 1, arrangedBy: 'auto', elements: [] },
] });

interface Setup {
  role: TripRole;
  enabled?: boolean;
  useShared?: boolean | null;
  canEdit?: boolean;
}

const chapter = (canEdit: boolean, isShared: boolean): JournalChapterDto =>
  ({ id: isShared ? 'ch-shared' : 'ch-own', tripId: TRIP, isShared, ownerUserId: null, schemaVersion: 2, documentJson: DOC, revision: 1, canEdit, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '' }) as JournalChapterDto;

function journalResponse({ role, enabled = false, useShared = null, canEdit = true }: Setup): JournalResponseDto {
  const trip = {
    tripId: TRIP, title: 'Vienna', startDate: '2026-06-14', endDate: null, countries: [], note: '', imageAttachmentIds: [], canUploadPhotos: true, stops: [], images: [],
    role, sharedJournalEnabled: enabled, useSharedJournal: useShared, ownerDisplayName: 'Lena Hofer',
    days: [{ dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false }],
    activeChapter: chapter(canEdit, role === 'Owner' ? enabled : enabled && useShared === true),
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

async function mounted(setup: Setup, options: { desktop?: boolean; atCover?: boolean } = {}) {
  mocks.journal.mockResolvedValue(journalResponse(setup));
  setViewport(options.desktop ?? true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <JournalBook initialTripId={options.atCover ? undefined : TRIP} onNavigateToAtlas={vi.fn()} renderHeader={headerHost} /> }]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByTestId('book');
  if (options.atCover) await screen.findByTestId('book-cover');
  else await screen.findAllByTestId('book-page');
  return client;
}

const header = () => within(screen.getByTestId('app-header'));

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
beforeEach(() => {
  mocks.book.mockResolvedValue(bookDto);
  mocks.save.mockImplementation(async (_t: string, body: { documentJson: string; expectedRevision: number }) => ({ ...chapter(true, false), documentJson: body.documentJson, revision: body.expectedRevision + 1 }));
  mocks.list.mockResolvedValue([]);
});
afterEach(() => vi.clearAllMocks());

describe('Share and chapter settings in the header', () => {
  it('owner: one Share button after the mode slot, with no separate settings button', async () => {
    await mounted({ role: 'Owner' });
    const ids = [...screen.getByTestId('desk-actions').querySelectorAll('[data-fold-item]')].map((node) => (node as HTMLElement).dataset.foldItem);
    expect(ids).toEqual(['status', 'mode', 'share']);
    expect(header().getByTestId('share-open')).toHaveAccessibleName('Share');
    expect(header().queryByTestId('chapter-settings-open')).toBeNull();
  });

  it('owner: the Share menu holds the chapter settings under the link form', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    const popover = await screen.findByTestId('share-popover');
    expect(within(popover).getByTestId('share-create')).toBeInTheDocument();
    const settings = within(popover).getByTestId('share-chapter-settings');
    expect(within(settings).getByRole('heading', { name: 'Chapter settings' })).toBeInTheDocument();
    expect(within(settings).getByRole('switch', { name: 'Shared chapter' })).toBeInTheDocument();
    expect(within(settings).getByTestId('chapter-fill-row')).toBeInTheDocument();
  });

  it('the Share menu ends with an Open trip link to the trip', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    const link = within(await screen.findByTestId('share-popover')).getByTestId('open-trip');
    expect(link).toHaveAttribute('href', `/trips/${TRIP}`);
    expect(link).toHaveTextContent('Open trip');
  });

  it('the chapter settings menu of a role without Share has the Open trip link too', async () => {
    await mounted({ role: 'Viewer' });
    fireEvent.click(header().getByTestId('chapter-settings-open'));
    expect(within(await screen.findByTestId('chapter-settings-popover')).getByTestId('open-trip')).toHaveAttribute('href', `/trips/${TRIP}`);
  });

  it('Escape closes the Share menu and focus returns to the Share button', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    const popover = await screen.findByTestId('share-popover');
    fireEvent.keyDown(popover, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('share-popover')).toBeNull());
    await waitFor(() => expect(header().getByTestId('share-open')).toHaveFocus());
  });

  it('editor on a personal chapter gets both; a joined editor still gets Share, which only explains', async () => {
    await mounted({ role: 'Editor', enabled: true, useShared: true });
    fireEvent.click(header().getByTestId('share-open'));
    expect(await screen.findByTestId('share-explain')).toHaveTextContent('Lena Hofer shares the shared chapter');
    expect(screen.queryByTestId('share-form')).toBeNull();
    expect(screen.queryByTestId('share-open-settings')).toBeNull();
    expect(header().queryByTestId('chapter-settings-open')).toBeNull();
    const settings = within(screen.getByTestId('share-popover')).getByTestId('share-chapter-settings');
    expect(within(settings).getByRole('radio', { name: /Shared/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('an editor who has not chosen is told to choose first instead of being given a form the server would refuse', async () => {
    await mounted({ role: 'Editor', enabled: true, useShared: null });
    fireEvent.click(header().getByTestId('share-open'));
    expect(await screen.findByTestId('share-choose')).toHaveTextContent('Choose your chapter first');
    expect(screen.queryByTestId('share-form')).toBeNull();
    expect(mocks.list).not.toHaveBeenCalled();
    const settings = within(screen.getByTestId('share-popover')).getByTestId('share-chapter-settings');
    expect(within(settings).getAllByRole('radio')).toHaveLength(2);
  });

  it('viewer: the chapter settings button only, and it holds the fill row alone', async () => {
    await mounted({ role: 'Viewer' });
    expect(header().getByTestId('share-open')).toBeDisabled();
    fireEvent.click(header().getByTestId('chapter-settings-open'));
    expect(await screen.findByTestId('chapter-fill-row')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('on the cover Share is a disabled placeholder and there is no settings button', async () => {
    await mounted({ role: 'Owner' }, { atCover: true });
    expect(header().getByTestId('share-open')).toBeDisabled();
    expect(header().getByTestId('share-open')).toHaveAttribute('title', 'Nothing to share on this page');
    expect(header().queryByTestId('chapter-settings-open')).toBeNull();
  });

  it('the fill row opens the fill card in reading mode and Done returns focus to the Share button', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    fireEvent.click(await screen.findByTestId('chapter-fill-row'));
    const card = await screen.findByTestId('fill-mode-card');
    expect(within(card).getByTestId('fill-mode-assist')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(card).getByTestId('fill-mode-done'));
    await waitFor(() => expect(screen.queryByTestId('fill-mode-card')).toBeNull());
    await waitFor(() => expect(header().getByTestId('share-open')).toHaveFocus());
  });

  it('turning sharing on as the owner calls the settings endpoint and the card shows the switch on', async () => {
    mocks.settings.mockResolvedValue({ tripId: TRIP, sharedJournalEnabled: true, useSharedJournal: true, activeChapter: chapter(true, true) } as JournalChapterStateDto);
    await mounted({ role: 'Owner' });
    mocks.journal.mockResolvedValue(journalResponse({ role: 'Owner', enabled: true }));
    fireEvent.click(header().getByTestId('share-open'));
    fireEvent.click(await screen.findByRole('switch', { name: 'Shared chapter' }));
    await waitFor(() => expect(mocks.settings).toHaveBeenCalledWith(TRIP, { sharedJournalEnabled: true }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Shared chapter' })).toBeChecked());
  });
});

describe('opt-in banner', () => {
  it('shows for an undecided editor while sharing is on, joins on one press and is gone afterwards', async () => {
    mocks.membership.mockResolvedValue({ tripId: TRIP, sharedJournalEnabled: true, useSharedJournal: true, activeChapter: chapter(true, true) } as JournalChapterStateDto);
    await mounted({ role: 'Editor', enabled: true, useShared: null });
    const banner = await screen.findByTestId('opt-in-banner');
    expect(banner).toHaveTextContent('Lena Hofer shared this chapter.');
    mocks.journal.mockResolvedValue(journalResponse({ role: 'Editor', enabled: true, useShared: true }));
    fireEvent.click(within(banner).getByRole('button', { name: 'Join shared chapter' }));
    await waitFor(() => expect(mocks.membership).toHaveBeenCalledWith(TRIP, { useSharedJournal: true }));
    await waitFor(() => expect(screen.queryByTestId('opt-in-banner')).toBeNull());
    expect(screen.getByTestId('book')).toHaveFocus();
  });

  it('keeping the own chapter records false and hides it', async () => {
    mocks.membership.mockResolvedValue({ tripId: TRIP, sharedJournalEnabled: true, useSharedJournal: false, activeChapter: chapter(true, false) } as JournalChapterStateDto);
    await mounted({ role: 'Editor', enabled: true, useShared: null });
    mocks.journal.mockResolvedValue(journalResponse({ role: 'Editor', enabled: true, useShared: false }));
    fireEvent.click(within(await screen.findByTestId('opt-in-banner')).getByRole('button', { name: 'Keep my own' }));
    await waitFor(() => expect(mocks.membership).toHaveBeenCalledWith(TRIP, { useSharedJournal: false }));
    await waitFor(() => expect(screen.queryByTestId('opt-in-banner')).toBeNull());
  });

  it('a refused choice keeps the banner and says so', async () => {
    mocks.membership.mockRejectedValue(new Error('offline'));
    await mounted({ role: 'Editor', enabled: true, useShared: null });
    fireEvent.click(within(await screen.findByTestId('opt-in-banner')).getByRole('button', { name: 'Join shared chapter' }));
    expect(await screen.findByTestId('opt-in-error')).toBeInTheDocument();
    expect(screen.getByTestId('opt-in-banner')).toBeInTheDocument();
  });

  it.each([
    ['an owner', { role: 'Owner', enabled: true } as Setup],
    ['a viewer', { role: 'Viewer', enabled: true } as Setup],
    ['an editor who chose already', { role: 'Editor', enabled: true, useShared: false } as Setup],
    ['an editor while sharing is off', { role: 'Editor', enabled: false, useShared: null } as Setup],
  ])('does not show for %s', async (_name, setup) => {
    await mounted(setup);
    expect(screen.queryByTestId('opt-in-banner')).toBeNull();
  });

  it('is not on the cover', async () => {
    await mounted({ role: 'Editor', enabled: true, useShared: null }, { atCover: true });
    expect(screen.queryByTestId('opt-in-banner')).toBeNull();
  });
});

describe('on the phone', () => {
  const openMenu = () => fireEvent.click(screen.getByTestId('phone-menu'));

  it('opens Share and Chapter settings from the menu sheet as bottom sheets', async () => {
    await mounted({ role: 'Owner' }, { desktop: false });
    expect(screen.queryByTestId('share-open')).toBeNull();
    openMenu();
    fireEvent.click(await screen.findByTestId('phone-menu-share'));
    const sheet = await screen.findByTestId('share-sheet');
    expect(within(sheet).getByRole('heading', { name: 'Share this chapter' })).toBeInTheDocument();
    expect(within(sheet).getByTestId('share-create')).toBeInTheDocument();
  });

  it('the menu sheet has an Open trip row linking to the trip, for a viewer too', async () => {
    await mounted({ role: 'Viewer', canEdit: false }, { desktop: false });
    openMenu();
    expect(await screen.findByTestId('phone-menu-open-trip')).toHaveAttribute('href', `/trips/${TRIP}`);
  });

  it('a viewer is offered Chapter settings only', async () => {
    await mounted({ role: 'Viewer' }, { desktop: false });
    openMenu();
    expect(await screen.findByTestId('phone-menu-chapter-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('phone-menu-share')).toBeNull();
  });

  it('while designing, Share is in the menu sheet, not a button in the bar', async () => {
    await mounted({ role: 'Owner' }, { desktop: false });
    fireEvent.click(screen.getByTestId('design-toggle'));
    const bar = within(await screen.findByTestId('phone-header'));
    expect(bar.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(bar.getByTestId('phone-menu'));
    fireEvent.click(await screen.findByTestId('phone-menu-share'));
    expect(await screen.findByTestId('share-sheet')).toBeInTheDocument();
  });

  it('while designing, a role without Share gets Chapter settings in the menu sheet', async () => {
    await mounted({ role: 'Viewer' }, { desktop: false });
    fireEvent.click(screen.getByTestId('design-toggle'));
    fireEvent.click(within(await screen.findByTestId('phone-header')).getByTestId('phone-menu'));
    expect(screen.queryByTestId('phone-menu-share')).toBeNull();
    fireEvent.click(await screen.findByTestId('phone-menu-chapter-settings'));
    expect(await screen.findByTestId('chapter-settings-sheet')).toBeInTheDocument();
  });

  it('shows the opt-in as a card', async () => {
    await mounted({ role: 'Editor', enabled: true, useShared: null }, { desktop: false });
    expect(await screen.findByTestId('opt-in-banner')).toHaveAttribute('data-layout', 'card');
  });
});
