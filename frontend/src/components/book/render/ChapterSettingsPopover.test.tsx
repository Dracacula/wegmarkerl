import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { chapterSharing, type SharingFacts } from '../domain/chapterSharing';
import type { FillMode } from '../domain/chapterTypes';
import type { MembershipOutcome } from '../state/useChapterMembership';
import { ChapterSettingsPopover } from './ChapterSettingsPopover';

const trip = (extra: Partial<JournalTripDto> = {}) => ({ tripId: 't1', title: 'Vienna', ownerDisplayName: 'Lena Hofer', sharedJournalEnabled: false, ...extra }) as JournalTripDto;
const FACTS: SharingFacts = { role: 'Owner', sharedJournalEnabled: false, useSharedJournal: null, canEdit: true, onChapterPage: true };

function setup(facts: Partial<SharingFacts>, options: { fillMode?: FillMode; outcome?: MembershipOutcome } = {}) {
  const merged = { ...FACTS, ...facts };
  const setSharedEnabled = vi.fn(async () => options.outcome ?? 'ok');
  const chooseMembership = vi.fn(async () => options.outcome ?? 'ok');
  const onOpenFill = vi.fn();
  function Host() {
    const [open, setOpen] = useState(true);
    return (
      <ChapterSettingsPopover
        trip={trip({ sharedJournalEnabled: merged.sharedJournalEnabled })}
        sharing={chapterSharing(merged)}
        fillMode={options.fillMode ?? 'assist'}
        chapterName="Vienna"
        design={false}
        open={open}
        onOpenChange={setOpen}
        onOpenFill={onOpenFill}
        setSharedEnabled={setSharedEnabled}
        chooseMembership={chooseMembership}
      />
    );
  }
  render(<Host />);
  return { setSharedEnabled, chooseMembership, onOpenFill };
}

beforeAll(() => setAppLocale('en'));

describe('ChapterSettingsPopover parts per role', () => {
  it('owner: the shared switch and the fill row, nothing else', async () => {
    setup({ role: 'Owner', sharedJournalEnabled: true });
    expect(await screen.findByRole('heading', { name: 'Chapter settings' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Shared chapter' })).toBeChecked();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByTestId('chapter-fill-row')).toHaveTextContent('Assist');
  });

  it('editor with sharing on: the two radio cards and the fill row', async () => {
    setup({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: false });
    expect(await screen.findByRole('radio', { name: /Personal/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Shared/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByTestId('chapter-fill-row')).toBeInTheDocument();
  });

  it('editor with sharing off, and a viewer: only the fill row, under their own chapter name', async () => {
    setup({ role: 'Editor' });
    expect(await screen.findByTestId('chapter-fill-row')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('viewer: only the fill row, and the card says it is their chapter', async () => {
    setup({ role: 'Viewer' });
    expect(await screen.findByText('Vienna, your chapter')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-fill-row')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});

describe('ChapterSettingsPopover actions', () => {
  it('turns sharing on from the switch', async () => {
    const { setSharedEnabled } = setup({ role: 'Owner', sharedJournalEnabled: false });
    fireEvent.click(await screen.findByRole('switch', { name: 'Shared chapter' }));
    expect(setSharedEnabled).toHaveBeenCalledWith('t1', true);
  });

  it('choosing Shared or Personal applies at once, and the chosen card is not asked again', async () => {
    const { chooseMembership } = setup({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: false });
    fireEvent.click(await screen.findByRole('radio', { name: /Personal/ }));
    expect(chooseMembership).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: /Shared/ }));
    expect(chooseMembership).toHaveBeenCalledWith('t1', true);
  });

  it('moves the choice with the arrow keys', async () => {
    const { chooseMembership } = setup({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: false });
    fireEvent.keyDown(await screen.findByRole('radio', { name: /Personal/ }), { key: 'ArrowLeft' });
    expect(chooseMembership).toHaveBeenCalledWith('t1', true);
  });

  it('says so when the change was refused, and when unsaved edits stand in the way', async () => {
    const failed = setup({ role: 'Owner' }, { outcome: 'failed' });
    fireEvent.click(await screen.findByRole('switch', { name: 'Shared chapter' }));
    expect(await screen.findByTestId('chapter-settings-error')).toHaveTextContent('That could not be saved. Try again.');
    expect(failed.setSharedEnabled).toHaveBeenCalledOnce();
  });

  it('names unsaved changes as the reason', async () => {
    setup({ role: 'Owner' }, { outcome: 'unsaved' });
    fireEvent.click(await screen.findByRole('switch', { name: 'Shared chapter' }));
    await waitFor(() => expect(screen.getByTestId('chapter-settings-error')).toHaveTextContent('not saved yet'));
  });

  it('the fill row closes the card and hands over to the fill dialog', async () => {
    const { onOpenFill } = setup({ role: 'Owner' });
    fireEvent.click(await screen.findByTestId('chapter-fill-row'));
    expect(onOpenFill).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByTestId('chapter-settings-popover')).toBeNull());
  });

  it('speaks German', async () => {
    setAppLocale('de');
    setup({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: true }, { fillMode: 'manual' });
    expect(await screen.findByRole('heading', { name: 'Kapiteleinstellungen' })).toBeInTheDocument();
    expect(screen.getByText('Dein Kapitel für diese Reise')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-fill-row')).toHaveTextContent('Wie sich dieses Kapitel füllt');
    setAppLocale('en');
  });
});
