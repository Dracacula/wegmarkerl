import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setAppLocale } from '@/i18n';
import type { JournalPersonDto, JournalSharingDto, JournalTripDto, TripRole } from '@/lib/types';
import { ARCHIVE_LIMIT_PER_TRIP } from '../../config/membership';
import { sharingDto, waitingCopyDto } from '../../membership.testutil';
import type { MembershipOutcome } from '../../state/useChapterMembership';
import { forgetSessionNotes } from '../note/noteStore';
import { TogetherBody } from './TogetherBody';
import type { TogetherView } from './useTogetherPanel';
import type { JournalDocumentV2 } from '../../domain/chapterDocument';

const mocks = vi.hoisted(() => ({ people: vi.fn(), person: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journalPeople: mocks.people, updateJournalPerson: mocks.person } } };
});
vi.mock('../archive/ArchiveList', () => ({
  ArchiveList: ({ tripId, backLabel, onBack }: { tripId: string; backLabel: string; onBack(): void }) => (
    <button type="button" data-testid="archive-list" data-trip={tripId} onClick={onBack}>
      {backLabel}
    </button>
  ),
}));

const person = (userId: string, displayName: string, role: TripRole, extra: Partial<JournalPersonDto> = {}): JournalPersonDto => ({ userId, displayName, role, state: 'None', inSharedChapter: false, ...extra });
const PEOPLE = [
  person('lena', 'Lena', 'Owner', { inSharedChapter: true }),
  person('jonas', 'Jonas', 'Editor', { state: 'Joined', inSharedChapter: true }),
  person('sami', 'Sami', 'Editor', { state: 'Invited' }),
  person('kim', 'Kim', 'Editor', { state: 'Declined' }),
  person('mara', 'Mara', 'Viewer'),
];

interface Setup {
  role?: TripRole;
  sharing?: Partial<JournalSharingDto>;
  own?: boolean;
  outcome?: MembershipOutcome;
  /** Texts of the note elements of the chapter on screen; the mark tells the old private note. */
  notes?: readonly (readonly [string, (true | 'edited')?])[];
}

function setup({ role = 'Editor', sharing = {}, own = true, outcome = 'ok', notes = [] }: Setup = {}) {
  const elements = notes.map(([text, mark], index) => ({ id: `n${index}`, type: 'note', text, ...(mark && { [mark === true ? 'legacyNote' : 'legacyNoteEdited']: true }) }));
  const membership = { docOf: vi.fn(() => ({ pages: [{ id: 'p', elements }] }) as unknown as JournalDocumentV2), setSharing: vi.fn(async () => outcome), answer: vi.fn(async () => outcome), takeCopy: vi.fn(async () => outcome) };
  const trip = { tripId: 't', role, ownerDisplayName: 'Lena', sharing: sharingDto(sharing), activeChapter: own ? { id: 'c' } : null } as JournalTripDto;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Host() {
    const [view, setView] = useState<TogetherView>('main');
    return <TogetherBody trip={trip} chapterName="Vienna" userId={role === 'Owner' ? 'lena' : 'sami'} membership={membership} view={view} setView={setView} onReadArchived={vi.fn()} sheet={false} />;
  }
  render(
    <QueryClientProvider client={client}>
      <Host />
    </QueryClientProvider>
  );
  return membership;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const missing = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();
const row = (name: string) => within(screen.getAllByTestId('together-person').find((item) => item.textContent?.includes(name))!);

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  mocks.people.mockResolvedValue({ sharingEnabled: true, people: PEOPLE });
  mocks.person.mockResolvedValue({ sharingEnabled: true, people: PEOPLE });
});
afterEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  forgetSessionNotes();
});

describe('owner', () => {
  const owner: Setup = { role: 'Owner', sharing: { inSharedChapter: true, sharedWith: ['Jonas'] } };

  it('offers each person the fitting action, and none to owners and viewers', async () => {
    setup(owner);
    expect(await screen.findByText('Lena (you)')).toBeInTheDocument();
    expect(row('Jonas').getByRole('button', { name: 'Remove Jonas from the shared chapter' })).toBeInTheDocument();
    expect(row('Sami').getByRole('button', { name: 'Withdraw the invitation for Sami' })).toBeInTheDocument();
    expect(row('Kim').getByRole('button', { name: 'Invite again' })).toBeInTheDocument();
    expect(row('Mara').queryByRole('button')).toBeNull();
    expect(row('Lena').queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('together-archive')).toBeNull();
  });

  it('asks before removing, keeps the person on cancel and returns focus to the row', async () => {
    setup(owner);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Jonas from the shared chapter' }));
    expect(mocks.person).not.toHaveBeenCalled();
    expect(button('Keep Jonas')).toHaveFocus();
    fireEvent.click(button('Keep Jonas'));
    expect(button('Remove Jonas from the shared chapter')).toHaveFocus();
    fireEvent.click(button('Remove Jonas from the shared chapter'));
    fireEvent.click(button('Remove from chapter'));
    await waitFor(() => expect(mocks.person).toHaveBeenCalledWith('t', 'jonas', 'Remove'));
  });

  it('turns sharing off only after asking, naming who gets a copy', async () => {
    const membership = setup(owner);
    fireEvent.click(screen.getByRole('switch', { name: 'Shared chapter' }));
    expect(membership.setSharing).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Turn off sharing?' })).toHaveTextContent('Jonas can keep a copy');
    expect(button('Keep sharing')).toHaveFocus();
    fireEvent.click(button('Turn off sharing'));
    await waitFor(() => expect(membership.setSharing).toHaveBeenCalledWith('t', false));
  });

  it('turns sharing on without asking', async () => {
    const membership = setup({ role: 'Owner', sharing: { enabled: false } });
    fireEvent.click(screen.getByRole('switch', { name: 'Shared chapter' }));
    await waitFor(() => expect(membership.setSharing).toHaveBeenCalledWith('t', true));
    expect(mocks.people).not.toHaveBeenCalled();
  });

  it('says that a step on a person failed', async () => {
    mocks.person.mockRejectedValue(new Error('offline'));
    setup(owner);
    fireEvent.click(await screen.findByRole('button', { name: 'Invite again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That could not be saved. Try again.');
    expect(button('Invite again')).toBeEnabled();
  });
});

describe('member', () => {
  it('invited: accepts or declines, both off while one is saving', async () => {
    const membership = setup({ sharing: { state: 'Invited', sharedWith: ['Lena', 'Jonas'] } });
    expect(screen.getByRole('group', { name: 'Lena invites you to the shared chapter' })).toHaveTextContent('with Lena and Jonas');
    membership.answer.mockReturnValue(new Promise(() => {}));
    fireEvent.click(button('Accept'));
    expect(membership.answer).toHaveBeenCalledWith('t', 'Accept');
    expect(button('Joining')).toBeDisabled();
    expect(button('Decline')).toBeDisabled();
  });

  it('cannot accept while the archive is full', () => {
    setup({ sharing: { state: 'Invited', archivedChapterCount: ARCHIVE_LIMIT_PER_TRIP } });
    expect(button('Accept')).toBeDisabled();
    expect(button('Decline')).toBeEnabled();
    expect(screen.getByText(/Delete an archived chapter first/)).toBeInTheDocument();
  });

  it('joined: asks how to leave, stays on request with focus back on Leave', async () => {
    const membership = setup({ sharing: { state: 'Joined', inSharedChapter: true, sharedWith: ['Lena'] } });
    fireEvent.click(button('Leave'));
    expect(button('Stay')).toHaveFocus();
    fireEvent.click(button('Stay'));
    expect(button('Leave')).toHaveFocus();
    fireEvent.click(button('Leave'));
    fireEvent.click(button('Leave, copy later'));
    await waitFor(() => expect(membership.answer).toHaveBeenCalledWith('t', 'LeaveWithoutCopy'));
  });

  it('keeps the question open and says why when the edits are not saved', async () => {
    setup({ sharing: { state: 'Joined', inSharedChapter: true }, outcome: 'unsaved' });
    fireEvent.click(button('Leave'));
    fireEvent.click(button('Leave and keep a copy'));
    expect(await screen.findByRole('alert')).toHaveTextContent('not saved yet');
    expect(button('Leave and keep a copy')).toBeEnabled();
  });

  it('left: can return', async () => {
    const membership = setup({ sharing: { state: 'Left' } });
    fireEvent.click(button('Return to the shared chapter'));
    await waitFor(() => expect(membership.answer).toHaveBeenCalledWith('t', 'Return'));
  });

  it('removed: takes the copy, or puts it off and still can', async () => {
    const membership = setup({ sharing: { state: 'Removed', waitingCopy: waitingCopyDto() }, own: false });
    expect(screen.getByRole('group', { name: 'Lena removed you from the shared chapter' })).toBeInTheDocument();
    missing('Return to the shared chapter');
    fireEvent.click(button('Not now'));
    fireEvent.click(button('Make my copy'));
    await waitFor(() => expect(membership.takeCopy).toHaveBeenCalledWith('t'));
  });

  it('declined: offers nothing to answer', () => {
    setup({ sharing: { state: 'Declined' } });
    expect(screen.getByText('You declined the invitation')).toBeInTheDocument();
    missing('Accept');
    missing('Return to the shared chapter');
  });

  it('sharing off: no people, the archive row opens this trip and Back returns to the row', () => {
    setup({ sharing: { enabled: false, archivedChapterCount: 2 } });
    expect(screen.queryByText('In this chapter')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Archive\s*2 chapters to read/ }));
    expect(screen.getByTestId('archive-list')).toHaveAttribute('data-trip', 't');
    fireEvent.click(button('Back'));
    expect(screen.getByTestId('together-archive')).toHaveFocus();
  });

  it('a viewer is not listed the people', () => {
    setup({ role: 'Viewer', sharing: { archivedChapterCount: 1 } });
    expect(mocks.people).not.toHaveBeenCalled();
    expect(screen.getByTestId('together-archive')).toBeInTheDocument();
    missing('Accept');
  });
});

describe('owner with an old private note', () => {
  const SECRET = 'Door code 4417';
  const asking: Setup = { role: 'Owner', sharing: { enabled: false }, notes: [[SECRET, true], ['written in the book']] };
  const flip = () => fireEvent.click(screen.getByRole('switch', { name: 'Shared chapter' }));
  const question = () => screen.queryByRole('group', { name: 'Share your old private note too?' });

  it('asks before turning on, quoting the note, with the safe choice focused', () => {
    const membership = setup(asking);
    flip();
    expect(membership.setSharing).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Shared chapter' })).not.toBeChecked();
    expect(question()).toHaveTextContent('Everyone who joins the shared chapter can read it.');
    expect(question()).toHaveTextContent(SECRET);
    expect(question()).not.toHaveTextContent('written in the book');
    expect(button('Leave the note out')).toHaveFocus();
  });

  it('asks for an old note that was edited in the book too', () => {
    const membership = setup({ ...asking, notes: [[`${SECRET}!`, 'edited']] });
    flip();
    expect(membership.setSharing).not.toHaveBeenCalled();
    expect(question()).toHaveTextContent(`${SECRET}!`);
  });

  it.each([
    ['Leave the note out', false],
    ['Share the note too', true],
  ])('%s turns sharing on with that choice and returns to the switch', async (name, share) => {
    const membership = setup(asking);
    flip();
    fireEvent.click(button(name));
    await waitFor(() => expect(question()).toBeNull());
    expect(membership.setSharing).toHaveBeenCalledWith('t', true, share);
    expect(screen.getByRole('switch', { name: 'Shared chapter' })).toHaveFocus();
  });

  it.each(['button', 'Escape'])('closes on %s without saving and returns to the switch', (how) => {
    const membership = setup(asking);
    flip();
    if (how === 'button') fireEvent.click(button('Not now'));
    else expect(fireEvent.keyDown(button('Leave the note out'), { key: 'Escape' })).toBe(false);
    expect(question()).toBeNull();
    expect(membership.setSharing).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Shared chapter' })).toHaveFocus();
  });

  it('shows progress on the pressed button, keeps everything else off and ignores Escape', () => {
    const membership = setup(asking);
    membership.setSharing.mockReturnValue(new Promise(() => {}));
    flip();
    fireEvent.click(button('Share the note too'));
    expect(button('Turning on')).toBeDisabled();
    expect(button('Leave the note out')).toBeDisabled();
    expect(button('Not now')).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Shared chapter' })).toBeDisabled();
    expect(question()).toHaveAttribute('aria-busy', 'true');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(question()).not.toBeNull();
  });

  it('stays open after a failure, with the focus back on the pressed button', async () => {
    setup({ ...asking, outcome: 'failed' });
    flip();
    fireEvent.click(button('Share the note too'));
    expect(await screen.findByRole('alert')).toHaveTextContent('That could not be saved. Try again.');
    expect(question()).not.toBeNull();
    expect(button('Share the note too')).toHaveFocus();
  });

  it.each([
    ['there is none', []],
    ['it is empty', [['  ', true]]],
    ['the text was written in the book', [[SECRET]]],
  ] as const)('turns on at once when %s', async (_case, notes) => {
    const membership = setup({ ...asking, notes });
    flip();
    await waitFor(() => expect(membership.setSharing).toHaveBeenCalledWith('t', true));
    expect(question()).toBeNull();
  });

  const kept: Setup = { role: 'Owner', sharing: { inSharedChapter: true, oldPrivateNote: `${SECRET}\n\nsecond line` } };

  it('offers the left-out note and shows it read-only, returning to the row on Back', () => {
    setup(kept);
    const row = () => button(/Old private note.*Only you can read it\./);
    fireEvent.click(row());
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByTestId('together-old-note').textContent).toContain(`${SECRET}\n\nsecond line`);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(button('Back')).toHaveFocus();
    fireEvent.click(button('Back'));
    expect(row()).toHaveFocus();
  });

  it.each([
    ['one note holds it', [[`${SECRET}\r\nmore`]], `${SECRET}\nmore`],
    ['it is split over several notes', [['more', true], [SECRET, true]], `${SECRET} more`],
  ] as const)('has no row while %s', (_case, notes, oldPrivateNote) => {
    setup({ ...kept, sharing: { ...kept.sharing, oldPrivateNote }, notes });
    expect(screen.queryByText('Old private note')).toBeNull();
  });

  it.each([null, '  '])('has no row when nothing was kept (%j)', (oldPrivateNote) => {
    setup({ ...kept, sharing: { ...kept.sharing, oldPrivateNote } });
    expect(screen.queryByText('Old private note')).toBeNull();
  });
});
