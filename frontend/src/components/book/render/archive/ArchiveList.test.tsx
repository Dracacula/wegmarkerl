import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setAppLocale } from '@/i18n';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { ArchiveList } from './ArchiveList';

const mocks = vi.hoisted(() => ({ journalArchive: vi.fn(), deleteArchivedJournalChapter: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, ...mocks } } };
});

const archived = (overrides: Partial<JournalArchivedChapterDto> = {}): JournalArchivedChapterDto => ({
  chapterId: 'one',
  tripId: 't1',
  tripTitle: 'Vienna',
  archivedAt: '2026-12-23T12:00:00Z',
  createdAt: '2026-12-01T12:00:00Z',
  isUntakenCopy: false,
  pageCount: 14,
  shareLinkCount: 2,
  ...overrides,
});

const onBack = vi.fn();
const onRead = vi.fn();

function show(tripId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ArchiveList tripId={tripId} backLabel="Contents" onBack={onBack} onRead={onRead} />
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  await setAppLocale('en');
  mocks.journalArchive.mockResolvedValue([archived(), archived({ chapterId: 'two', tripId: 't2', tripTitle: 'Tuscany', isUntakenCopy: true, shareLinkCount: 0, pageCount: 1 })]);
  mocks.deleteArchivedJournalChapter.mockResolvedValue(undefined);
});

describe('ArchiveList', () => {
  it('labels own chapters and untaken copies, and reads the pressed one', async () => {
    show();
    expect(await screen.findByText('Your chapter until Dec 23, 14 pages')).toBeInTheDocument();
    expect(screen.getByText(/^Copy from Dec 1.*, 1 page$/)).toBeInTheDocument();
    expect(screen.getByText('2 share links still open')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Read' })[0]);
    expect(onRead).toHaveBeenCalledWith(expect.objectContaining({ chapterId: 'one' }));
  });

  it('keeps to one trip when asked', async () => {
    show('t2');
    expect(await screen.findByText('Tuscany')).toBeInTheDocument();
    expect(screen.queryByText('Vienna')).toBeNull();
  });

  it('asks before deleting, naming the links, and gives focus back on keeping', async () => {
    show();
    const remove = await screen.findByRole('button', { name: 'Delete archived chapter, Your chapter until Dec 23' });
    fireEvent.click(remove);
    const ask = screen.getByRole('alertdialog');
    expect(ask).toHaveTextContent('2 share links stop working.');
    const keep = within(ask).getByRole('button', { name: 'Keep chapter' });
    expect(keep).toHaveFocus();
    fireEvent.keyDown(keep, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete archived chapter, Your chapter until Dec 23' })).toHaveFocus();
    expect(mocks.deleteArchivedJournalChapter).not.toHaveBeenCalled();
  });

  it('switches both actions off while deleting and offers it again after a failure', async () => {
    let fail: (reason: unknown) => void = () => {};
    mocks.deleteArchivedJournalChapter.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Delete archived chapter, Your/ }));
    const confirm = () => screen.getByRole('button', { name: 'Delete for good' });
    fireEvent.click(confirm());
    expect(confirm()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep chapter' })).toBeDisabled();
    fail(new Error('offline'));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be deleted');
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByText('Vienna')).toBeNull());
    expect(screen.getByRole('button', { name: 'Contents' })).toHaveFocus();
  });

  it('says when nothing is archived', async () => {
    mocks.journalArchive.mockResolvedValue([]);
    show();
    expect(await screen.findByText('Nothing archived yet')).toBeInTheDocument();
  });

  it('offers to try again when loading fails', async () => {
    mocks.journalArchive.mockRejectedValueOnce(new Error('offline'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Vienna')).toBeInTheDocument();
  });
});
