import { useState, type ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto, ShareLinkDto } from '@/lib/types';
import { useChapterLinks } from '../state/useChapterLinks';
import { ShareChapterBody } from './ShareChapterBody';
import { ShareChapterPopover } from './ShareChapterPopover';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), revoke: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, shares: { ...actual.api.shares, listJournal: mocks.list, createJournal: mocks.create, revokeJournal: mocks.revoke } } };
});

const TRIP = { tripId: '00000000-0000-4000-8000-000000000001', title: 'Vienna', ownerDisplayName: 'Lena Hofer' } as JournalTripDto;
const link = (id: string, label: string, extra: Partial<ShareLinkDto> = {}): ShareLinkDto =>
  ({ id, token: `t-${id}`, label, scopeType: 'Journal', scopedDayIds: [], scopedStopIds: [], includePrivateNotes: false, includeTickets: false, expiresAt: null, createdAt: '2026-12-18T10:00:00Z', shareUrl: `http://x/s/t-${id}`, ...extra }) as ShareLinkDto;

function Host({ access = 'create' }: { access?: 'create' | 'explain' | 'choose' }) {
  const [open, setOpen] = useState(true);
  const links = useChapterLinks({ tripId: TRIP.tripId, enabled: open, untitled: 'Untitled link' });
  return <ShareChapterPopover trip={TRIP} access={access} links={links} today="2026-12-18" chapterName="Vienna" design={false} iconOnly={false} open={open} onOpenChange={setOpen} />;
}

const wrap = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([]);
  mocks.create.mockReset();
  mocks.revoke.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  setAppLocale('en');
});

describe('ShareChapterPopover', () => {
  it('names the chapter and offers the create form with the upcoming-days note', async () => {
    wrap(<Host />);
    expect(await screen.findByRole('heading', { name: 'Share this chapter' })).toBeInTheDocument();
    expect(screen.getByText('Vienna')).toBeInTheDocument();
    expect(screen.getByTestId('share-link-name')).toBeInTheDocument();
    expect(screen.getByText('Share links skip upcoming days')).toBeInTheDocument();
    expect(screen.queryByTestId('share-expiry-date')).toBeNull();
  });

  it('shows two placeholder rows while the list loads, with the form already usable', async () => {
    mocks.list.mockReturnValue(new Promise(() => {}));
    wrap(<Host />);
    expect(await screen.findByTestId('share-links-loading')).toBeInTheDocument();
    expect(screen.getByTestId('share-create')).toBeEnabled();
  });

  it('says there are no links yet', async () => {
    wrap(<Host />);
    expect(await screen.findByTestId('share-links-empty')).toHaveTextContent('No links yet.');
  });

  it('says the list could not load and reloads it', async () => {
    mocks.list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([link('a', 'Grandma')]);
    wrap(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('Grandma')).toBeInTheDocument();
  });

  it('asks for a date only when one is picked: tomorrow at the earliest, and Create waits for it', async () => {
    mocks.create.mockResolvedValue(link('b', 'Untitled link'));
    wrap(<Host />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Pick a date' }));
    const date = screen.getByTestId('share-expiry-date');
    expect(date).toHaveAttribute('min', '2026-12-19');
    expect(screen.getByTestId('share-create')).toBeDisabled();
    fireEvent.change(date, { target: { value: '2026-12-31' } });
    expect(screen.getByTestId('share-create')).toBeEnabled();
    fireEvent.click(screen.getByTestId('share-create'));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(TRIP.tripId, { label: 'Untitled link', expiresAt: '2026-12-31T23:59:59Z' }));
    await waitFor(() => expect(screen.queryByTestId('share-expiry-date')).toBeNull());
  });

  it('moves between the two expiry choices with the arrow keys', async () => {
    wrap(<Host />);
    const none = await screen.findByRole('radio', { name: 'No expiry' });
    fireEvent.keyDown(none, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Pick a date' })).toHaveAttribute('aria-checked', 'true');
  });

  it('creates a link: it lists first, takes focus on its Copy button and the form clears', async () => {
    mocks.list.mockResolvedValue([link('a', 'Old')]);
    mocks.create.mockResolvedValue(link('b', 'For the grandparents'));
    wrap(<Host />);
    await screen.findByText('Old');
    fireEvent.change(screen.getByTestId('share-link-name'), { target: { value: 'For the grandparents' } });
    fireEvent.click(screen.getByTestId('share-create'));
    await waitFor(() => expect(screen.getAllByTestId('share-link-row').map((row) => row.dataset.linkId)).toEqual(['b', 'a']));
    expect(mocks.create).toHaveBeenCalledWith(TRIP.tripId, { label: 'For the grandparents', expiresAt: null });
    expect(screen.getByRole('button', { name: 'Copy link For the grandparents' })).toHaveFocus();
    expect(screen.getByTestId('share-link-name')).toHaveValue('');
  });

  it('on a failed create keeps what was typed, says so and offers Try again', async () => {
    mocks.create.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(link('b', 'Grandma'));
    wrap(<Host />);
    await screen.findByTestId('share-links-empty');
    fireEvent.change(screen.getByTestId('share-link-name'), { target: { value: 'Grandma' } });
    fireEvent.click(screen.getByTestId('share-create'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The link was not created.');
    expect(screen.getByTestId('share-link-name')).toHaveValue('Grandma');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Grandma', { selector: 'b' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('revokes in the row: the row asks, Keep link leaves it, Revoke link removes it', async () => {
    mocks.list.mockResolvedValue([link('a', 'Grandma'), link('b', 'Club')]);
    wrap(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Grandma' }));
    const ask = screen.getByTestId('share-revoke-confirm');
    expect(ask).toHaveTextContent('Revoke “Grandma”?');
    expect(ask).toHaveTextContent('Anyone who has this link loses access right away.');
    expect(screen.getByRole('button', { name: 'Keep link' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Keep link' }));
    expect(screen.queryByTestId('share-revoke-confirm')).toBeNull();
    expect(mocks.revoke).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Grandma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    await waitFor(() => expect(screen.queryByText('Grandma')).toBeNull());
    expect(mocks.revoke).toHaveBeenCalledWith(TRIP.tripId, 'a');
    expect(screen.getByText('Club')).toBeInTheDocument();
  });

  it('Escape in the revoke question keeps the link and the popover open', async () => {
    mocks.list.mockResolvedValue([link('a', 'Grandma')]);
    wrap(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Grandma' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Keep link' }), { key: 'Escape' });
    expect(screen.queryByTestId('share-revoke-confirm')).toBeNull();
    expect(screen.getByTestId('share-popover')).toBeInTheDocument();
  });

  it('copies a link, shows Copied for two seconds and announces it', async () => {
    mocks.list.mockResolvedValue([link('a', 'Grandma')]);
    wrap(<Host />);
    const copy = await screen.findByRole('button', { name: 'Copy link Grandma' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => void fireEvent.click(copy));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('http://x/s/t-a');
    expect(copy).toHaveTextContent('Copied');
    expect(within(screen.getByTestId('share-popover')).getAllByRole('status').some((node) => node.textContent === 'Copied')).toBe(true);
    await act(async () => void vi.advanceTimersByTime(2100));
    expect(copy).toHaveTextContent('Copy');
    expect(copy).not.toHaveTextContent('Copied');
  });

  it('shows the dates of each link and scrolls the list from the fifth link on', async () => {
    mocks.list.mockResolvedValue([
      link('a', 'One', { expiresAt: '2026-12-31T23:59:59Z' }),
      link('b', 'Two'),
      link('c', 'Three'),
      link('d', 'Four'),
    ]);
    const { unmount } = wrap(<Host />);
    expect(await screen.findByText('Created Dec 18, expires Dec 31')).toBeInTheDocument();
    expect(screen.getAllByText('Created Dec 18, no expiry')).toHaveLength(3);
    expect(screen.getByTestId('share-links').className).not.toContain('overflow-y-auto');
    unmount();
    mocks.list.mockResolvedValue([link('a', 'One'), link('b', 'Two'), link('c', 'Three'), link('d', 'Four'), link('e', 'Five')]);
    wrap(<Host />);
    await screen.findByText('Five');
    expect(screen.getByTestId('share-links').className).toContain('overflow-y-auto');
  });

  it('for a joined editor without links explains, without a form or a list', async () => {
    wrap(<Host access="explain" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith(TRIP.tripId));
    expect(await screen.findByTestId('share-explain')).toHaveTextContent('Lena Hofer shares the shared chapter');
    expect(screen.getByTestId('share-explain')).toHaveTextContent('only its owner, Lena Hofer, can create links');
    expect(screen.getByTestId('share-explain')).toHaveTextContent('switch back in the chapter settings');
    expect(screen.queryByTestId('share-form')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Links to your personal chapter/ })).toBeNull();
    expect(screen.queryByTestId('share-links-empty')).toBeNull();
    expect(screen.queryByTestId('share-open-settings')).toBeNull();
  });

  it.each(['explain', 'choose'] as const)('in the %s state lists the links that are still open, below the explanation and without a form', async (access) => {
    mocks.list.mockResolvedValue([link('a', 'Grandma'), link('b', 'Club')]);
    wrap(<Host access={access} />);
    const heading = await screen.findByRole('heading', { name: /Links to your personal chapter/ });
    expect(heading).toHaveTextContent('2');
    expect(screen.getByText('Still open to anyone who has them. They show your personal chapter, not the shared one.')).toBeInTheDocument();
    expect(screen.getByTestId(`share-${access}`).compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('share-form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link Club' }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('http://x/s/t-b'));
  });

  it('a joined editor revokes a link; with the last one the section goes and focus stays in the popover', async () => {
    mocks.list.mockResolvedValue([link('a', 'Grandma')]);
    wrap(<Host access="explain" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Grandma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Links to your personal chapter/ })).toBeNull());
    expect(mocks.revoke).toHaveBeenCalledWith(TRIP.tripId, 'a');
    expect(screen.getByTestId('share-explain')).toHaveFocus();
  });

  it('on the phone focus moves to Open chapter settings after the last link is revoked', async () => {
    mocks.list.mockResolvedValue([link('a', 'Grandma')]);
    function Sheet() {
      const links = useChapterLinks({ tripId: TRIP.tripId, enabled: true, untitled: 'Untitled link' });
      return <ShareChapterBody trip={TRIP} access="explain" links={links} today="2026-12-18" sheet onOpenSettings={() => {}} />;
    }
    wrap(<Sheet />);
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Grandma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    await waitFor(() => expect(screen.getByTestId('share-open-settings')).toHaveFocus());
  });

  it('a joined editor sees no placeholder while the links load, but is told when they could not', async () => {
    let fail: (error: Error) => void = () => {};
    mocks.list.mockReturnValueOnce(new Promise((_, reject) => (fail = reject))).mockReturnValueOnce(new Promise(() => {}));
    wrap(<Host access="explain" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(screen.queryByTestId('share-links-loading')).toBeNull();
    await act(async () => fail(new Error('offline')));
    expect(await screen.findByTestId('share-links-error')).toHaveTextContent('Your links could not be loaded.');
    expect(screen.queryByText(/Still open to anyone/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByTestId('share-links-loading')).toBeInTheDocument();
  });

  it('speaks German with the long labels wrapping instead of being cut', async () => {
    setAppLocale('de');
    mocks.list.mockResolvedValue([link('a', 'Wanderfreunde aus Graz mit einem sehr langen Namen für die Reise', { expiresAt: '2026-12-31T23:59:59Z' })]);
    wrap(<Host />);
    expect(await screen.findByRole('heading', { name: 'Kapitel teilen' })).toBeInTheDocument();
    expect(screen.getByText('Freigabelinks lassen kommende Tage aus')).toBeInTheDocument();
    expect(await screen.findByTestId('share-link-row')).toHaveTextContent(/Erstellt am 18\.\s?Dez\., läuft am 31\.\s?Dez\. ab/);
    expect(screen.getByRole('button', { name: /Kopieren|Link .* kopieren/ })).toHaveTextContent('Kopieren');
    expect(screen.getByText(/Wanderfreunde/, { selector: 'b' }).className).toContain('break-words');
  });
});
