import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import type { MembershipOutcome } from '../state/useChapterMembership';
import { OptInBanner, type OptInLayout } from './OptInBanner';

const TRIP = { tripId: 't1', title: 'Vienna', ownerDisplayName: 'Lena Hofer' } as JournalTripDto;

function setup(outcome: MembershipOutcome = 'ok', layout: OptInLayout = 'pill') {
  const chooseMembership = vi.fn(async () => outcome);
  const onChosen = vi.fn();
  render(<OptInBanner trip={TRIP} layout={layout} chooseMembership={chooseMembership} onChosen={onChosen} />);
  return { chooseMembership, onChosen };
}

beforeAll(() => setAppLocale('en'));

describe('OptInBanner', () => {
  it('names who shared the chapter and offers exactly two choices, with no way to dismiss it', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Shared chapter' })).toHaveTextContent('Lena Hofer shared this chapter. Design it together or keep your own.');
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Join shared chapter', 'Keep my own']);
  });

  it('Join shared chapter records the choice and hands focus on', async () => {
    const { chooseMembership, onChosen } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Join shared chapter' }));
    await waitFor(() => expect(onChosen).toHaveBeenCalledOnce());
    expect(chooseMembership).toHaveBeenCalledWith('t1', true);
  });

  it('Keep my own records the opposite choice', async () => {
    const { chooseMembership, onChosen } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Keep my own' }));
    await waitFor(() => expect(onChosen).toHaveBeenCalledOnce());
    expect(chooseMembership).toHaveBeenCalledWith('t1', false);
  });

  it('cannot be answered twice while the answer is on its way', async () => {
    let finish: (outcome: MembershipOutcome) => void = () => {};
    const chooseMembership = vi.fn(() => new Promise<MembershipOutcome>((resolve) => (finish = resolve)));
    render(<OptInBanner trip={TRIP} layout="pill" chooseMembership={chooseMembership} onChosen={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join shared chapter' }));
    expect(screen.getByRole('button', { name: 'Keep my own' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Join shared chapter' }));
    expect(chooseMembership).toHaveBeenCalledOnce();
    finish('ok');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep my own' })).toBeEnabled());
  });

  it.each([
    ['failed', 'That could not be saved. Try again.'],
    ['unsaved', 'not saved yet'],
  ] as const)('stays, says why (%s) and lets the reader answer again', async (outcome, message) => {
    const { onChosen } = setup(outcome);
    fireEvent.click(screen.getByRole('button', { name: 'Join shared chapter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onChosen).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Join shared chapter' })).toBeEnabled();
  });

  it('keeps the pill at one line: the error replaces the sentence instead of adding a row', async () => {
    setup('failed', 'pill');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my own' }));
    const alert = await screen.findByRole('alert');
    expect(screen.getByTestId('opt-in-banner').contains(alert)).toBe(true);
    expect(screen.queryByText(/Design it together/)).toBeNull();
  });

  it('as a card on the phone stacks the buttons and shows the error under the text', async () => {
    setup('failed', 'card');
    expect(screen.getByTestId('opt-in-banner')).toHaveAttribute('data-layout', 'card');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my own' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Design it together/)).toBeInTheDocument();
  });

  it('speaks German', () => {
    setAppLocale('de');
    setup();
    expect(screen.getByRole('button', { name: 'Geteiltem Kapitel beitreten' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eigenes behalten' })).toBeInTheDocument();
    expect(screen.getByTestId('opt-in-banner')).toHaveTextContent('Lena Hofer hat dieses Kapitel geteilt.');
    setAppLocale('en');
  });
});
