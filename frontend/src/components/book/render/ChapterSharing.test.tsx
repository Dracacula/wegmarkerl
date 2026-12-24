import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../pointerEvent.testutil';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalChapterDto, JournalChapterStateDto, JournalResponseDto, JournalTripDto, TripRole } from '@/lib/types';
import { defaultBookDocument } from '../domain/bookDocument';
import { renderJournalBook, stubViewport } from '../bookHarness.testutil';
import { sharingDto } from '../membership.testutil';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), save: vi.fn(), answer: vi.fn(), settings: vi.fn(), people: vi.fn(), list: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book, saveJournalChapter: mocks.save, answerJournalMembership: mocks.answer, updateJournalSettings: mocks.settings, journalPeople: mocks.people },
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
  joined?: boolean;
  canEdit?: boolean;
}

const chapter = (canEdit: boolean, isShared: boolean): JournalChapterDto =>
  ({ id: isShared ? 'ch-shared' : 'ch-own', tripId: TRIP, isShared, ownerUserId: null, schemaVersion: 2, documentJson: DOC, revision: 1, canEdit, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '' }) as JournalChapterDto;

function sharingOf({ role, enabled = false, joined = false }: Setup) {
  const inSharedChapter = enabled && (role === 'Owner' || joined);
  return sharingDto({ enabled, inSharedChapter, state: joined ? 'Joined' : enabled && role === 'Editor' ? 'Invited' : 'None', sharedWith: inSharedChapter ? ['Jonas'] : [] });
}

const changed = (setup: Setup): JournalChapterStateDto => ({ tripId: TRIP, sharing: sharingOf(setup), activeChapter: journalResponse(setup).trips[0].activeChapter! });

function journalResponse({ role, enabled = false, joined = false, canEdit = true }: Setup): JournalResponseDto {
  const trip = {
    tripId: TRIP, title: 'Vienna', startDate: '2026-06-14', endDate: null, countries: [], note: '', imageAttachmentIds: [], canUploadPhotos: true, stops: [], images: [],
    role, sharing: sharingOf({ role, enabled, joined }), ownerDisplayName: 'Lena Hofer',
    days: [{ dayId: DAY0, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Old town', isUpcoming: false }],
    activeChapter: chapter(canEdit, sharingOf({ role, enabled, joined }).inSharedChapter),
  } as unknown as JournalTripDto;
  return { trips: [trip], scratchedCount: 0, underFoilCount: 0, today: TODAY };
}

const bookDto: JournalBookDto = { documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null };

async function mounted(setup: Setup, options: { desktop?: boolean; atCover?: boolean } = {}) {
  mocks.journal.mockResolvedValue(journalResponse(setup));
  stubViewport({ desktop: options.desktop ?? true, reducedMotion: true });
  renderJournalBook({ initialTripId: options.atCover ? undefined : TRIP });
  await screen.findByTestId('book');
  if (options.atCover) await screen.findByTestId('book-cover');
  else await screen.findAllByTestId('book-page');
}

const header = () => within(screen.getByTestId('app-header'));

beforeAll(() => setAppLocale('en'));

beforeEach(() => {
  mocks.book.mockResolvedValue(bookDto);
  mocks.save.mockImplementation(async (_t: string, body: { documentJson: string; expectedRevision: number }) => ({ ...chapter(true, false), documentJson: body.documentJson, revision: body.expectedRevision + 1 }));
  mocks.list.mockResolvedValue([]);
  mocks.people.mockResolvedValue({ sharingEnabled: true, people: [] });
});
afterEach(() => vi.clearAllMocks());

describe('Share and chapter settings in the header', () => {
  it('owner: one Share button after the mode slot, with no separate settings button', async () => {
    await mounted({ role: 'Owner' });
    const ids = [...screen.getByTestId('desk-actions').querySelectorAll('[data-fold-item]')].map((node) => (node as HTMLElement).dataset.foldItem);
    expect(ids).toEqual(['status', 'mode', 'together', 'share']);
    expect(header().getByTestId('share-open')).toHaveAccessibleName('Share');
    expect(header().queryByTestId('chapter-settings-open')).toBeNull();
  });

  it('owner: the Share menu holds the chapter settings under the link form and ends with an Open trip link', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    const popover = await screen.findByTestId('share-popover');
    expect(within(popover).getByTestId('share-create')).toBeInTheDocument();
    const settings = within(popover).getByTestId('share-chapter-settings');
    expect(within(settings).getByRole('heading', { name: 'Chapter settings' })).toBeInTheDocument();
    expect(within(settings).queryByRole('switch')).toBeNull();
    expect(within(settings).getByTestId('chapter-fill-row')).toBeInTheDocument();
    const link = within(popover).getByTestId('open-trip');
    expect(link).toHaveAttribute('href', `/trips/${TRIP}`);
    expect(link).toHaveTextContent('Open trip');
  });

  it('Escape closes the Share menu and focus returns to the Share button', async () => {
    await mounted({ role: 'Owner' });
    fireEvent.click(header().getByTestId('share-open'));
    const popover = await screen.findByTestId('share-popover');
    fireEvent.keyDown(popover, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('share-popover')).toBeNull());
    await waitFor(() => expect(header().getByTestId('share-open')).toHaveFocus());
  });

  it('a joined editor gets a Share that only explains, with the chapter settings', async () => {
    await mounted({ role: 'Editor', enabled: true, joined: true });
    fireEvent.click(header().getByTestId('share-open'));
    expect(await screen.findByTestId('share-explain')).toHaveTextContent('Lena Hofer shares the shared chapter');
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith(TRIP));
    expect(screen.queryByTestId('share-form')).toBeNull();
    expect(header().queryByTestId('chapter-settings-open')).toBeNull();
    expect(within(screen.getByTestId('share-popover')).getByTestId('chapter-fill-row')).toBeInTheDocument();
  });

  it('an invited editor can share their own chapter', async () => {
    await mounted({ role: 'Editor', enabled: true });
    fireEvent.click(header().getByTestId('share-open'));
    expect(await screen.findByTestId('share-form')).toBeInTheDocument();
  });

  it('viewer: Share is disabled; the chapter settings button holds the fill row alone, with the Open trip link', async () => {
    await mounted({ role: 'Viewer' });
    expect(header().getByTestId('share-open')).toBeDisabled();
    fireEvent.click(header().getByTestId('chapter-settings-open'));
    expect(await screen.findByTestId('chapter-fill-row')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(within(screen.getByTestId('chapter-settings-popover')).getByTestId('open-trip')).toHaveAttribute('href', `/trips/${TRIP}`);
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

});

describe('Together', () => {
  it('sits left of Share, names the count and returns focus on Escape', async () => {
    await mounted({ role: 'Owner', enabled: true });
    const button = header().getByTestId('together-open');
    expect(button).toHaveAccessibleName('Together: 2 in the shared chapter');
    fireEvent.click(button);
    const popover = await screen.findByTestId('together-popover');
    expect(within(popover).getByRole('switch', { name: 'Shared chapter' })).toBeChecked();
    fireEvent.keyDown(popover, { key: 'Escape' });
    await waitFor(() => expect(header().getByTestId('together-open')).toHaveFocus());
  });

  it('turning sharing on calls the settings endpoint and the panel stays open with the switch on', async () => {
    mocks.settings.mockResolvedValue(changed({ role: 'Owner', enabled: true }));
    await mounted({ role: 'Owner' });
    mocks.journal.mockResolvedValue(journalResponse({ role: 'Owner', enabled: true }));
    fireEvent.click(header().getByTestId('together-open'));
    fireEvent.click(await screen.findByRole('switch', { name: 'Shared chapter' }));
    await waitFor(() => expect(mocks.settings).toHaveBeenCalledWith(TRIP, { sharedJournalEnabled: true }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Shared chapter' })).toBeChecked());
  });

  it('is not offered to an editor while nothing is shared, nor on the cover', async () => {
    await mounted({ role: 'Editor' });
    expect(header().queryByTestId('together-open')).toBeNull();
  });

  it('is not on the cover for an owner', async () => {
    await mounted({ role: 'Owner', enabled: true }, { atCover: true });
    expect(header().queryByTestId('together-open')).toBeNull();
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

  it('opens Together from the menu sheet and gives focus back to the menu button', async () => {
    await mounted({ role: 'Editor', enabled: true, joined: true }, { desktop: false });
    openMenu();
    fireEvent.click(await screen.findByTestId('phone-menu-together'));
    const sheet = await screen.findByTestId('together-sheet');
    expect(sheet).toHaveTextContent('You are in the shared chapter');
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.getByTestId('phone-menu')).toHaveFocus());
  });
});

describe('A journal kept on the device', () => {
  beforeEach(() => {
    installFakeApp({});
    keepTripsOnPhone();
  });
  afterEach(removeFakeApp);

  it('explains that sharing needs a server, and keeps the chapter settings', async () => {
    await mounted({ role: 'Owner' });
    expect(header().queryByTestId('together-open')).toBeNull();
    expect(header().getByTestId('chapter-settings-open')).toBeInTheDocument();

    fireEvent.click(header().getByTestId('share-open'));
    const dialog = await screen.findByRole('dialog', { name: 'Sharing needs a server' });
    expect(within(dialog).getByRole('link', { name: 'Export trip' })).toHaveAttribute('href', expect.stringContaining(TRIP));
    expect(within(dialog).getByRole('button', { name: 'Connect to a server' })).toBeInTheDocument();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('opens the same dialog from the menu on a small screen', async () => {
    await mounted({ role: 'Owner' }, { desktop: false });
    fireEvent.click(screen.getByTestId('phone-menu'));
    fireEvent.click(await screen.findByTestId('phone-menu-share'));
    expect(await screen.findByRole('dialog', { name: 'Sharing needs a server' })).toBeInTheDocument();
  });
});
