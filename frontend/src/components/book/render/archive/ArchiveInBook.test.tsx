import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../pointerEvent.testutil';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { ApiError } from '@/lib/api';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { defaultBookDocument } from '../../domain/bookDocument';
import { chapterDto, datedTrip, journalResponse, renderJournalBook, stubViewport } from '../../bookHarness.testutil';
import { sharingDto } from '../../membership.testutil';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn(), journalArchive: vi.fn(), archivedJournalChapter: vi.fn(), deleteArchivedJournalChapter: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, ...mocks } } };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('../mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const opener = { id: 'op', kind: 'opener' as const, arrangedBy: 'auto' as const, elements: [] };

const day = { id: 'd', kind: 'day' as const, dayId: 'd1', arrangedBy: 'auto' as const, elements: [] };

function journal(archivedChapterCount: number, pages: Parameters<typeof datedTrip>[3] = [opener]) {
  const trip = datedTrip('trip-a', 'Vienna', [['d1', '2026-06-14']], pages);
  return journalResponse([{ ...trip, role: 'Editor', sharing: sharingDto({ enabled: false, archivedChapterCount }) }], '2026-06-15');
}

const archived = (chapterId: string, overrides: Partial<JournalArchivedChapterDto> = {}): JournalArchivedChapterDto => ({
  chapterId, tripId: 'trip-a', tripTitle: 'Vienna', archivedAt: '2026-12-23T12:00:00Z', createdAt: '2026-12-01T12:00:00Z', isUntakenCopy: false, pageCount: 1, shareLinkCount: 0, ...overrides,
});
const line = (name: RegExp | string = /^Vienna, Your chapter until/) => screen.findByRole('button', { name });
const archiveLink = () => screen.queryByRole('button', { name: /^Archive/ });
const openKeys = () => screen.getAllByTestId('book-page').filter((page) => !page.closest('[data-testid="book-parked"]')).map((page) => page.dataset.pageKey);

async function openContents() {
  renderJournalBook();
  await waitFor(() => expect(screen.queryByTestId('book-loading')).toBeNull());
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  await screen.findByTestId('book-contents');
}

async function openArchive() {
  await openContents();
  fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
  return line();
}

beforeEach(async () => {
  vi.clearAllMocks();
  stubViewport({ reducedMotion: true });
  await setAppLocale('en');
  mocks.journal.mockResolvedValue(journal(1));
  mocks.book.mockResolvedValue({ documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null });
  mocks.journalArchive.mockResolvedValue([archived('old')]);
  mocks.deleteArchivedJournalChapter.mockResolvedValue(undefined);
  mocks.archivedJournalChapter.mockResolvedValue(chapterDto('trip-a', { pages: [opener] }, { id: 'old', canEdit: false }));
});

describe('the archive in the book', () => {
  it('has neither a link nor pages with nothing archived', async () => {
    mocks.journal.mockResolvedValue(journal(0));
    await openContents();
    expect(archiveLink()).toBeNull();
    fireEvent.keyDown(document.body, { key: 'End' });
    for (let i = 0; i < 4; i += 1) fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(openKeys().join()).not.toContain('archive');
    expect(mocks.journalArchive).not.toHaveBeenCalled();
  });

  it('is the last entry of the contents, with its page number, and opens behind the last chapter', async () => {
    await openContents();
    const rows = within(screen.getByTestId('contents-list')).getAllByRole('listitem');
    const last = within(rows.at(-1)!).getByRole('button', { name: /^Archive/ });
    const number = within(last).getByTestId('contents-page-number').textContent;
    fireEvent.click(last);
    await line();
    const page = screen.getByTestId('book-archive').closest('[data-testid="book-page"]')!;
    expect(page).toHaveAttribute('data-page-number', number);
    expect(openKeys()).toContain('archive-0');
    expect(openKeys().join()).not.toContain('contents');
    const before = openKeys();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(openKeys()).toEqual(before);
  });

  it('is reached by turning on from the last chapter', async () => {
    renderJournalBook({ initialTripId: 'trip-a' });
    await screen.findByTestId('book');
    await waitFor(() => expect(screen.queryByTestId('book-loading')).toBeNull());
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(openKeys()).toContain('archive-0');
  });

  it('lies beside the last chapter page when that ends on the left', async () => {
    await openArchive();
    await waitFor(() => expect(openKeys()).toEqual(['trip-a:op', 'archive-0']));
  });

  it('lies on the left of an open book when the last chapter ends on the right', async () => {
    mocks.journal.mockResolvedValue(journal(1, [opener, day]));
    await openArchive();
    await waitFor(() => expect(openKeys()).toEqual(['archive-0', 'padding-archive']));
    expect(document.querySelector('[data-page-key="padding-archive"]')).not.toHaveAttribute('data-page-number');
  });

  it('is the last page on a phone, without a blank one behind it', async () => {
    stubViewport({ desktop: false, reducedMotion: true });
    mocks.journal.mockResolvedValue(journal(1, [opener, day]));
    renderJournalBook({ initialTripId: 'trip-a' });
    await waitFor(() => expect(screen.queryByTestId('book-loading')).toBeNull());
    for (let i = 0; i < 4; i += 1) fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(openKeys()).toEqual(['archive-0']);
  });

  it('goes back to its link in the contents', async () => {
    await openArchive();
    fireEvent.click(within(screen.getByTestId('book-archive')).getByRole('button', { name: 'Contents' }));
    await waitFor(() => expect(archiveLink()).toHaveFocus());
  });

  it('reads one chapter without any editing and closes back to its line', async () => {
    fireEvent.click(await openArchive());
    expect(await screen.findByText('Your chapter until Dec 23, read only')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId('book-page').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('design-toggle')).toBeNull();
    for (const page of screen.getAllByTestId('book-page')) expect(page).toHaveAttribute('data-mode', 'read');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const back = await line();
    await waitFor(() => expect(back).toHaveFocus());
  });

  it('closes on Escape', async () => {
    fireEvent.click(await openArchive());
    await screen.findByText(/read only$/);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(await line()).toBeInTheDocument();
  });

  it('asks above the open chapter before deleting it; Escape keeps it', async () => {
    fireEvent.click(await openArchive());
    fireEvent.click(await screen.findByRole('button', { name: /^Delete archived chapter/ }));
    const ask = screen.getByRole('alertdialog');
    fireEvent.keyDown(within(ask).getByRole('button', { name: 'Keep chapter' }), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: /^Delete archived chapter/ })).toHaveFocus();
    expect(mocks.deleteArchivedJournalChapter).not.toHaveBeenCalled();
  });

  it('deletes the open chapter and lands on the next one in the archive', async () => {
    mocks.journal.mockResolvedValue(journal(2));
    mocks.journalArchive.mockResolvedValue([archived('old'), archived('older', { archivedAt: '2026-12-11T12:00:00Z' })]);
    await openContents();
    fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
    fireEvent.click(await line('Vienna, Your chapter until Dec 23, 1 page'));
    fireEvent.click(await screen.findByRole('button', { name: /^Delete archived chapter/ }));
    mocks.journal.mockResolvedValue(journal(1));
    mocks.journalArchive.mockResolvedValue([archived('older', { archivedAt: '2026-12-11T12:00:00Z' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    const next = await line('Vienna, Your chapter until Dec 11, 1 page');
    await waitFor(() => expect(next).toHaveFocus());
    expect(screen.queryByRole('button', { name: /until Dec 23/ })).toBeNull();
    expect(mocks.deleteArchivedJournalChapter).toHaveBeenCalledWith('trip-a', 'old');
  });

  it('stays open and says so when deleting fails', async () => {
    mocks.deleteArchivedJournalChapter.mockRejectedValue(new Error('offline'));
    fireEvent.click(await openArchive());
    fireEvent.click(await screen.findByRole('button', { name: /^Delete archived chapter/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(await screen.findByText(/could not be deleted/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete for good' })).toBeEnabled();
  });

  it('goes back to the contents when the last archived chapter is deleted', async () => {
    fireEvent.click(await openArchive());
    fireEvent.click(await screen.findByRole('button', { name: /^Delete archived chapter/ }));
    mocks.journal.mockResolvedValue(journal(0));
    mocks.journalArchive.mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    await screen.findByTestId('book-contents');
    await waitFor(() => expect(archiveLink()).toBeNull());
    expect(openKeys().join()).toContain('contents-0');
  });

  it('closes back to the list in Together when it was opened there', async () => {
    renderJournalBook({ initialTripId: 'trip-a' });
    fireEvent.click(await screen.findByRole('button', { name: /^Together/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('button', { name: 'Read' })).toBeInTheDocument();
  });

  it('says when the chapter was deleted elsewhere and goes back to a fresh archive', async () => {
    mocks.archivedJournalChapter.mockRejectedValue(new ApiError(404, 'gone'));
    const read = await openArchive();
    mocks.journalArchive.mockResolvedValue([]);
    fireEvent.click(read);
    expect(await screen.findByRole('alert')).toHaveTextContent('This chapter was deleted.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Nothing archived yet')).toBeInTheDocument();
  });

  it('offers to try again on its page when loading fails', async () => {
    mocks.journalArchive.mockRejectedValue(new Error('offline'));
    await openContents();
    fireEvent.click(await screen.findByRole('button', { name: /^Archive/ }));
    const page = await screen.findByTestId('book-archive');
    expect(await within(page).findByRole('alert')).toHaveTextContent('could not be loaded');
    mocks.journalArchive.mockResolvedValue([archived('old')]);
    fireEvent.click(within(page).getByRole('button', { name: 'Try again' }));
    expect(await line()).toBeInTheDocument();
  });
});
