import { beforeAll, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToastProvider } from '@/components/ui';
import { setAppLocale } from '@/i18n';
import type { JournalSharingDto } from '@/lib/types';
import { chapterDto, journalTrip } from '../../bookHarness.testutil';
import { sharingDto, waitingCopyDto } from '../../membership.testutil';
import { useLostToast } from './useLostToast';

const MESSAGE = 'Your last changes could not be saved.';

function Book({ lostEditsIn, sharing }: { lostEditsIn: string | null; sharing: Partial<JournalSharingDto> }) {
  const trip = journalTrip({ tripId: 't', title: 'Vienna', role: 'Owner', sharing: sharingDto(sharing), activeChapter: chapterDto('t', { pages: [] }) });
  useLostToast(lostEditsIn, [trip]);
  return null;
}

const show = (lostEditsIn: string | null, sharing: Partial<JournalSharingDto> = { inSharedChapter: true }) => {
  const tree = () => (
    <ToastProvider>
      <Book lostEditsIn={lostEditsIn} sharing={sharing} />
    </ToastProvider>
  );
  const view = render(tree());
  return () => view.rerender(tree());
};

beforeAll(() => setAppLocale('en'));

it('names the trip whose last changes are lost, once', () => {
  const again = show('t');
  again();
  expect(screen.getAllByText(MESSAGE)).toHaveLength(1);
  expect(screen.getByText('Vienna')).toBeInTheDocument();
});

it('says nothing while nothing is lost', () => {
  show(null);
  expect(screen.queryByText(MESSAGE)).toBeNull();
});

it('leaves it to the notice on the page where a copy waits', () => {
  show('t', { state: 'Removed', waitingCopy: waitingCopyDto() });
  expect(screen.queryByText(MESSAGE)).toBeNull();
});
