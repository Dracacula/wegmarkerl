import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../pointerEvent.testutil';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setAppLocale } from '@/i18n';
import type { JournalSharingDto, JournalTripDto } from '@/lib/types';
import { ARCHIVE_LIMIT_PER_TRIP } from '../../config/membership';
import { journalTrip, chapterDto } from '../../bookHarness.testutil';
import { sharingDto, waitingCopyDto } from '../../membership.testutil';
import { BookActionsContext } from '../BookActionsContext';
import { ChapterNote } from './ChapterNote';
import { noteOf } from './noteModel';
import { forgetSessionNotes } from './noteStore';
import { LostNotice } from './LostNotice';
import { SharedWith } from './SharedWith';
import { WaitingPage } from './WaitingPage';

const mocks = vi.hoisted(() => ({ answer: vi.fn(), take: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, answerJournalMembership: mocks.answer, takeJournalCopy: mocks.take } } };
});

const chapterOf = () => undefined;

function trip(sharing: Partial<JournalSharingDto>, hasChapter = true): JournalTripDto {
  return journalTrip({
    tripId: 't',
    title: 'Vienna',
    role: 'Editor',
    ownerDisplayName: 'Lena',
    sharing: sharingDto(sharing),
    activeChapter: hasChapter ? chapterDto('t', { pages: [] }) : null,
  });
}

const invited = (stateChangedAt = '2026-12-23T10:00:00Z') => trip({ state: 'Invited', stateChangedAt, sharedWith: ['Lena', 'Jonas'] });
const removed = (copy = {}) => trip({ state: 'Removed', waitingCopy: waitingCopyDto(copy) }, false);

function view(value: JournalTripDto, { lost = false } = {}) {
  const note = noteOf(value, 'opener');
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div data-book-root="" tabIndex={-1}>
        {note && lost && <LostNotice note={note} />}
        {note && <ChapterNote trip={value} note={note} chapterOf={chapterOf} mode="spread" side="left" />}
        <WaitingPage trip={value} leafKind="opener" title="Vienna" chapterOf={chapterOf} lost={lost} />
      </div>
    </QueryClientProvider>
  );
}

const card = () => screen.queryByTestId('chapter-note');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(async () => {
  await setAppLocale('en');
  window.localStorage.clear();
  forgetSessionNotes();
  mocks.answer.mockReset();
  mocks.take.mockReset();
});

afterEach(() => vi.restoreAllMocks());

describe('the card per state', () => {
  it('asks an invited editor, and says their own chapter goes to the archive', async () => {
    mocks.answer.mockReturnValue(new Promise(() => {}));
    render(view(invited()));
    expect(screen.getByRole('region', { name: 'Lena invites you to the shared chapter' })).toHaveTextContent('Design it together with Lena and Jonas. Your own chapter goes to the archive');
    press('Accept');
    expect(screen.getByRole('button', { name: 'Joining' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled();
    await waitFor(() => expect(mocks.answer).toHaveBeenCalledWith('t', 'Accept'));
  });

  it('declines', async () => {
    mocks.answer.mockResolvedValue({ tripId: 't', sharing: sharingDto({ state: 'Declined' }), activeChapter: null });
    render(view(invited()));
    press('Decline');
    await waitFor(() => expect(mocks.answer).toHaveBeenCalledWith('t', 'Decline'));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-book-root'));
  });

  it('refuses joining while the archive is full', () => {
    render(view(trip({ state: 'Invited', archivedChapterCount: ARCHIVE_LIMIT_PER_TRIP })));
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeEnabled();
    expect(card()).toHaveTextContent('Delete one first.');
    expect(card()).not.toHaveTextContent('Design it together');
  });

  it('says one thing at a time: a failure replaces the text it would push away', async () => {
    mocks.answer.mockRejectedValue(new Error('offline'));
    render(view(trip({ state: 'Invited', archivedChapterCount: ARCHIVE_LIMIT_PER_TRIP })));
    press('Decline');
    expect(await within(card()!).findByRole('alert')).toHaveTextContent('That could not be saved. Try again.');
    expect(card()).not.toHaveTextContent('Delete one first.');
  });

  it('shortens long names on the card and keeps them whole for a screen reader', () => {
    const long = 'Maximiliane Oberhuber-Schwarzenegger';
    render(view({ ...trip({ state: 'Invited', sharedWith: [long, 'Jonas Berg'] }), ownerDisplayName: long }));
    expect(screen.getByRole('region', { name: `${long} invites you to the shared chapter` })).toBe(card());
    expect(card()).toHaveTextContent('Maximiliane O. invites you to the shared chapter');
    expect(card()).toHaveTextContent('Design it together with Maximiliane O. and Jonas Berg.');
  });

  it('ends the sentence with one full stop after a shortened name', () => {
    render(view(trip({ state: 'Invited', sharedWith: ['Maximiliane Oberhuber-Schwarzenegger'] })));
    expect(card()).toHaveTextContent('Design it together with Maximiliane O. Your own chapter goes to the archive');
  });

  it('offers a removed person their copy, and says when it failed', async () => {
    mocks.take.mockRejectedValue(new Error('offline'));
    render(view(removed()));
    expect(screen.getByRole('region', { name: 'Lena removed you from the shared chapter' })).toBeInTheDocument();
    expect(screen.queryByTestId('waiting-page')).toBeNull();
    press('Make my copy');
    expect(await screen.findByRole('alert')).toHaveTextContent('That could not be saved. Try again.');
    expect(screen.getByRole('button', { name: 'Make my copy' })).toBeEnabled();
    expect(mocks.take).toHaveBeenCalledWith('t');
  });

  it('says that sharing was turned off', () => {
    render(view(removed({ reason: 'SharingOff' })));
    expect(screen.getByRole('region', { name: 'Lena turned off sharing' })).toBeInTheDocument();
  });

  it('asks nothing after leaving: only the empty page', () => {
    render(view(removed({ reason: 'Left' })));
    expect(card()).toBeNull();
    expect(screen.getByTestId('waiting-page')).toHaveTextContent('Your chapter is still empty.');
    expect(screen.getByRole('button', { name: 'Make my copy' })).toBeInTheDocument();
  });

  it('reports lost edits above the book, or on the page once the card is gone', () => {
    render(view(removed(), { lost: true }));
    expect(screen.getByRole('alert')).toBe(screen.getByTestId('lost-notice'));
    expect(screen.getByTestId('lost-notice')).toHaveTextContent('Your last changes could not be saved.');
    press('Later');
    expect(screen.queryByTestId('lost-notice')).toBeNull();
    expect(within(screen.getByTestId('waiting-page')).getByRole('alert')).toHaveTextContent('Your last changes could not be saved.');
  });
});

describe('put aside and later', () => {
  it('keeps an invitation as a tab until a new one comes', () => {
    const first = render(view(invited()));
    press('Put aside');
    expect(card()).toBeNull();
    const tab = screen.getByRole('button', { name: 'Pull out the invitation' });
    expect(document.activeElement).toBe(tab);
    first.unmount();
    forgetSessionNotes();

    const again = render(view(invited()));
    press('Pull out the invitation');
    expect(document.activeElement).toBe(card());
    press('Put aside');
    again.rerender(view(invited('2026-12-24T10:00:00Z')));
    expect(card()).not.toBeNull();
  });

  it('hides the copy card for that copy only', () => {
    const rendered = render(view(removed()));
    press('Later');
    expect(card()).toBeNull();
    expect(screen.getByTestId('waiting-page')).toBeInTheDocument();
    rendered.rerender(view(removed({ chapterId: 'next' })));
    expect(card()).not.toBeNull();
  });

  it('lasts for the session when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    render(view(removed()));
    press('Later');
    expect(card()).toBeNull();
  });
});

describe('names on the first page', () => {
  const open = vi.fn();
  const line = (sharedWith: string[], openTogether: (() => void) | undefined = open) =>
    render(
      <BookActionsContext.Provider value={{ openLightbox: vi.fn(), openTogether }}>
        <SharedWith trip={trip({ state: 'Joined', inSharedChapter: true, sharedWith })} />
      </BookActionsContext.Provider>
    );

  it('names two and counts from the third', () => {
    line(['Lena', 'Jonas']);
    expect(screen.getByRole('button')).toHaveTextContent('with Lena and Jonas');
  });

  it('opens Together', () => {
    line(['Lena', 'Jonas', 'Mara', 'Ben']);
    expect(screen.getByRole('button')).toHaveTextContent('with Lena, Jonas and 2 others');
    fireEvent.click(screen.getByRole('button', { name: 'With Lena, Jonas and 2 others, open Together' }));
    expect(open).toHaveBeenCalled();
  });

  it('is absent where Together cannot be opened', () => {
    render(<SharedWith trip={trip({ inSharedChapter: true, sharedWith: ['Lena'] })} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
