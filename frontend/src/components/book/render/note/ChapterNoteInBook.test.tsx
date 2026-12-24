import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../pointerEvent.testutil';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalResponseDto, JournalSharingDto, JournalTripDto } from '@/lib/types';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { defaultBookDocument } from '../../domain/bookDocument';
import { chapterDto, enterDesign, journalTrip, renderJournalBook, stubViewport } from '../../bookHarness.testutil';
import { sharingDto, waitingCopyDto } from '../../membership.testutil';
import { forgetSessionNotes } from './noteStore';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book } } };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('../mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const pages = [
  { id: 'op', kind: 'opener' as const, arrangedBy: 'auto' as const, elements: [] },
  { id: 'c1', kind: 'custom' as const, arrangedBy: 'auto' as const, elements: [] },
];

const trip = (sharing: Partial<JournalSharingDto>, hasChapter = true): JournalTripDto =>
  journalTrip({
    tripId: 't',
    title: 'Vienna',
    role: 'Editor',
    ownerDisplayName: 'Lena',
    sharing: sharingDto(sharing),
    activeChapter: hasChapter ? chapterDto('t', { pages }, { isShared: true }) : null,
  });

const response = (value: JournalTripDto): JournalResponseDto => ({ trips: [value], scratchedCount: 0, underFoilCount: 0, today: '2026-12-23' });

async function mounted(value: JournalTripDto) {
  mocks.journal.mockResolvedValue(response(value));
  stubViewport({ reducedMotion: true });
  const rendered = renderJournalBook({ initialTripId: 't' });
  await screen.findByTestId('book');
  return rendered;
}

const position = () => screen.getByTestId('book-position').textContent;

beforeEach(async () => {
  await setAppLocale('en');
  window.localStorage.clear();
  forgetSessionNotes();
  mocks.book.mockResolvedValue({ documentJson: JSON.stringify(defaultBookDocument()), revision: 1, updatedAt: null });
});

describe('the card in the book', () => {
  it('keeps the page on a tap and turns it on a swipe', async () => {
    await mounted(trip({ state: 'Invited' }));
    const card = await screen.findByTestId('chapter-note');
    const before = position();
    const at = { pointerId: 1, pointerType: 'touch', button: 0, clientY: 100 };
    const targets = [card, screen.getByRole('button', { name: 'Put aside' }), card.querySelector('p')!];
    for (const target of targets) {
      fireEvent.pointerDown(target, { ...at, clientX: 300 });
      fireEvent.pointerUp(target, { ...at, clientX: 300 });
      expect(position()).toBe(before);
    }
    fireEvent.pointerDown(targets[1], { ...at, clientX: 100 });
    fireEvent.pointerMove(targets[1], { ...at, clientX: 300 });
    fireEvent.pointerUp(targets[1], { ...at, clientX: 300 });
    await waitFor(() => expect(position()).not.toBe(before));
  });

  it('puts someone removed while designing into reading mode, still at that chapter', async () => {
    const { client } = await mounted(trip({ state: 'Joined', inSharedChapter: true }));
    await enterDesign();
    const next = response(trip({ state: 'Removed', waitingCopy: waitingCopyDto() }, false));
    mocks.journal.mockResolvedValue(next);
    client.setQueryData(JOURNAL_QUERY_KEY, next);
    expect(await screen.findByRole('region', { name: 'Lena removed you from the shared chapter' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('design-toggle')).toHaveAttribute('aria-checked', 'false'));
    expect(screen.getAllByTestId('book-page').map((page) => page.getAttribute('data-page-key'))).toContain('t:opener');
  });
});
