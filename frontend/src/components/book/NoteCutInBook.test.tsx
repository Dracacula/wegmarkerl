import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import './pointerEvent.testutil';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalBookDto, JournalTripDto, SharedJournalDto } from '@/lib/types';
import { enterDesign, datedTrip, journalResponse, renderJournalBook, stubViewport } from './bookHarness.testutil';
import { restoreTextLayout, stubTextLayout } from './noteLayout.testutil';
import { defaultBookDocument } from './domain/bookDocument';
import type { JournalElement, JournalPageDocV2 } from './domain/chapterDocument';
import { SharedJournalBook } from './SharedJournalBook';
import { SingleChapterBook } from './render/SingleChapterBook';

const mocks = vi.hoisted(() => ({ journal: vi.fn(), book: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journal: mocks.journal, book: mocks.book } } };
});
vi.mock('@/components/atlas/countriesData', () => ({ loadCountriesData: () => new Promise(() => {}), loadedCountriesData: () => null }));
vi.mock('./render/mapPlate', () => ({ drawJournalMapPlate: vi.fn() }));

const TRIP = '00000000-0000-4000-8000-0000000000a1';
const DAY = '00000000-0000-4000-8000-0000000000a2';
const LONG = 'We walked along the harbour and stayed until the light was gone, then took the late tram home.';
const note = { id: 'n1', type: 'note', text: LONG, fontScale: 1, x: 10, y: 30, w: 60, h: 10, rotation: 0, zIndex: 1 } as JournalElement;
const pages: JournalPageDocV2[] = [
  { id: 'op', kind: 'opener', arrangedBy: 'auto', elements: [note] } as JournalPageDocV2,
  { id: 'd0', kind: 'day', dayId: DAY, dayNumber: 1, arrangedBy: 'auto', elements: [] } as JournalPageDocV2,
];
const documentJson = JSON.stringify({ version: 2, fillMode: 'autopilot', generatedDayKeys: [], removedDayKeys: [], pages });
const cover = { title: 'Lisbon', nameLine: 'Lena', linen: 'navy', foil: 'brass', emblem: 'compass', front: 'photo', photoAttachmentId: null };
const shared = {
  tripId: TRIP,
  title: 'Lisbon',
  startDate: '2026-06-14',
  days: [{ dayId: DAY, dayNumber: 1, kind: 'Day', date: '2026-06-14', title: 'Arrival', isUpcoming: false }],
  countries: [],
  stops: [],
  images: [],
  schemaVersion: 2,
  documentJson,
  cover,
  today: '2026-06-20',
  beginsOn: null,
  markers: [],
} as unknown as SharedJournalDto;

const readAll = () => screen.getByRole('button', { name: 'Read the whole note' });
const tag = () => screen.queryByTestId('book-note-cut-n1');
const openCover = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: /next pages?/i })[0]);
  await waitFor(() => expect(screen.queryByTestId('book-cover')).toBeNull());
};
const opensViewer = async () => {
  fireEvent.click(readAll());
  expect(within(await screen.findByRole('dialog')).getByText(LONG)).toBeInTheDocument();
};

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  stubTextLayout();
  stubViewport({ desktop: true, reducedMotion: true });
});
afterEach(() => {
  cleanup();
  restoreTextLayout();
});

describe('a cut-off note in the book', () => {
  it('opens in full on a share link, without the design tag', async () => {
    render(<SharedJournalBook journal={shared} shareToken="share-1" />);
    await openCover();
    expect(tag()).toBeNull();
    await opensViewer();
  });

  it('opens in full in an archived chapter', async () => {
    render(
      <SingleChapterBook trip={shared as unknown as JournalTripDto} documentJson={documentJson} today="2026-06-20" book={{ cover } as never} mode="spread" skipCover title="Lisbon" />
    );
    expect(tag()).toBeNull();
    await opensViewer();
  });

  it('a mouse drag that starts on it turns the page, opens nothing and leaves no second button to tab to', async () => {
    stubViewport({ desktop: false });
    render(<SharedJournalBook journal={shared} shareToken="share-1" />);
    await openCover();
    const button = await screen.findByRole('button', { name: 'Read the whole note' });
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 100 };
    fireEvent.pointerDown(button, { ...at, clientX: 300 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...at, clientX: 120 });
    expect(screen.getByTestId('book-turn')).toHaveAttribute('inert');
    fireEvent.pointerUp(screen.getByTestId('book'), { ...at, clientX: 120 });
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a button for its owner while reading, and only tagged while designing', async () => {
    mocks.journal.mockResolvedValue(journalResponse([datedTrip(TRIP, 'Lisbon', [[DAY, '2026-06-14']], pages)], '2026-06-15'));
    mocks.book.mockResolvedValue({ documentJson: JSON.stringify(defaultBookDocument()), revision: 1, cover } as unknown as JournalBookDto);
    renderJournalBook({ initialTripId: TRIP });
    await screen.findByTestId('book-note-n1');
    await opensViewer();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await enterDesign();
    expect(screen.queryByRole('button', { name: 'Read the whole note' })).toBeNull();
    expect(tag()).toHaveTextContent('Cut off');
  });
});
