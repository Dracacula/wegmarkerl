import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../pointerEvent.testutil';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { ApiError } from '@/lib/api';
import { defaultBookDocument } from '../../domain/bookDocument';
import { chapterDto, datedTrip, journalResponse, renderJournalBook, stubViewport } from '../../bookHarness.testutil';
import { sharingDto } from '../../membership.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), journalArchive: vi.fn(), archivedJournalChapter: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, ...mocks } } };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('../mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const opener = { id: 'op', kind: 'opener' as const, arrangedBy: 'auto' as const, elements: [] };

function journal(archivedChapterCount: number) {
  const trip = datedTrip('trip-a', 'Vienna', [['d1', '2026-06-14']], [opener]);
  return journalResponse([{ ...trip, role: 'Editor', sharing: sharingDto({ enabled: false, archivedChapterCount }) }], '2026-06-15');
}

const contentsLine = () => screen.queryByRole('button', { name: /^Archive/ });

async function openContents() {
  renderJournalBook();
  await waitFor(() => expect(screen.queryByTestId('book-loading')).toBeNull());
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  await screen.findByTestId('book-contents');
}

async function openArchive() {
  await openContents();
  fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
  return screen.findByRole('button', { name: 'Read' });
}

beforeEach(async () => {
  vi.clearAllMocks();
  stubViewport({ reducedMotion: true });
  await setAppLocale('en');
  mocks.journal.mockResolvedValue(journal(1));
  mocks.book.mockResolvedValue({ documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null });
  mocks.journalArchive.mockResolvedValue([
    { chapterId: 'old', tripId: 'trip-a', tripTitle: 'Vienna', archivedAt: '2026-12-23T12:00:00Z', createdAt: '2026-12-01T12:00:00Z', isUntakenCopy: false, pageCount: 1, shareLinkCount: 0 },
  ]);
  mocks.archivedJournalChapter.mockResolvedValue(chapterDto('trip-a', { pages: [opener] }, { id: 'old', canEdit: false }));
});

describe('the archive in the book', () => {
  it('shows its line in the contents only with something archived', async () => {
    mocks.journal.mockResolvedValue(journal(0));
    await openContents();
    expect(contentsLine()).toBeNull();
  });

  it('opens the list in the contents page and goes back to the line', async () => {
    await openArchive();
    fireEvent.click(within(screen.getByTestId('book-contents-archive')).getByRole('button', { name: 'Contents' }));
    await waitFor(() => expect(contentsLine()).toHaveFocus());
  });

  it('reads one chapter without any editing and closes back to the list', async () => {
    fireEvent.click(await openArchive());
    expect(await screen.findByText('Your chapter until Dec 23, read only')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId('book-page').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('design-toggle')).toBeNull();
    expect(screen.queryByTestId('book-contents')).toBeNull();
    for (const page of screen.getAllByTestId('book-page')) expect(page).toHaveAttribute('data-mode', 'read');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Read' })).toHaveFocus());
  });

  it('closes on Escape', async () => {
    fireEvent.click(await openArchive());
    await screen.findByText(/read only$/);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'Read' })).toBeInTheDocument();
  });

  it('closes back to the list in Together when it was opened there', async () => {
    renderJournalBook({ initialTripId: 'trip-a' });
    fireEvent.click(await screen.findByRole('button', { name: /^Together/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('button', { name: 'Read' })).toBeInTheDocument();
  });

  it('says when the chapter was deleted elsewhere and goes back to a fresh list', async () => {
    mocks.archivedJournalChapter.mockRejectedValue(new ApiError(404, 'gone'));
    const read = await openArchive();
    mocks.journalArchive.mockResolvedValue([]);
    fireEvent.click(read);
    expect(await screen.findByRole('alert')).toHaveTextContent('This chapter was deleted.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Nothing archived yet')).toBeInTheDocument();
  });
});
