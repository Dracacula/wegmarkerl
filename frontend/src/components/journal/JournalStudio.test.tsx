import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '@/i18n';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import type { SharedJournalDto } from '@/lib/types';
import type { JournalBookCoverDto, LegacyJournalResponse } from './bookDesign';
import type { CountriesDataset } from '@/components/atlas/countriesData';
import * as journalPlateRenderer from '@/components/book/render/mapPlate';
import {
  autoArrangePageElements,
  buildRichKeepsakeChapterDocument,
  Journal,
  ReadOnlyJournalBook,
} from './index';

const MOCK_DATASET: CountriesDataset = {
  version: 1,
  source: 'test',
  countries: [],
  byCode: new Map(),
};

const MOCK_COVER: JournalBookCoverDto = {
  coverColor: 'forest',
  emblem: 'compass',
  title: 'My Field Notes',
  subtitle: '2026',
  coverPhotoAttachmentId: null,
  goldFoil: true,
  embossed: true,
};

function makeJournalPayload(): LegacyJournalResponse {
  return {
    today: '2026-06-01',
    trips: [
      {
        tripId: 'trip-at-1',
        title: 'Alpine Spring',
        startDate: '2026-05-01',
        endDate: '2026-05-04',
        countries: [
          { code: 'AT', state: 'Scratched', isFirstVisit: true },
          { code: 'CH', state: 'Scratched', isFirstVisit: true },
        ],
        stops: [
          {
            stopId: 'stop-1',
            title: 'Innsbruck',
            countryCode: 'AT',
            latitude: 47.2692,
            longitude: 11.4041,
            dayNumber: 1,
            dayId: 'day-1',
          },
        ],
        note: 'First warm evening in Tyrol.',
        imageAttachmentIds: [],
        images: [],
        canUploadPhotos: true,
        days: [
          { dayId: 'day-1', kind: 'Day', date: '2026-05-01', dayNumber: 1, title: 'Day 1', isUpcoming: false },
        ],
        role: 'Owner',
        sharedJournalEnabled: false,
        ownerDisplayName: 'Alex',
        useSharedJournal: false,
        activeChapter: {
          id: 'ch-1',
          tripId: 'trip-at-1',
          isShared: false,
          ownerUserId: 'user-1',
          schemaVersion: 1,
          revision: 1,
          canEdit: true,
          updatedByUserId: 'user-1',
          updatedByDisplayName: 'Alex',
          createdAt: '2026-05-05T12:00:00Z',
          updatedAt: '2026-05-05T12:00:00Z',
          documentJson: JSON.stringify({
            version: 1,
            generatedDayKeys: ['intro', 'day-1'],
            pages: [
              {
                id: 'p-0',
                dayId: 'day-1',
                dayNumber: 1,
                elements: [
                  { id: 'el-map', type: 'map', x: 7, y: 12, w: 86, h: 43, rotation: 0, zIndex: 1, style: 'taped' },
                  { id: 'el-stats', type: 'stats', x: 7, y: 60, w: 86, h: 24, rotation: 0, zIndex: 2, style: 'ledger', distanceUnit: 'km' },
                ],
              },
              {
                id: 'p-1',
                dayId: 'day-1',
                dayNumber: 1,
                elements: [
                  { id: 'el-stops', type: 'stops', x: 7, y: 12, w: 86, h: 28, rotation: 0, zIndex: 1, scope: 'all', dayId: null, dayNumber: null },
                  { id: 'el-weather', type: 'weather', x: 7, y: 44, w: 41, h: 19, rotation: 0, zIndex: 2, condition: 'sunny', tempHighC: 22, tempLowC: 11, unit: 'C', locationLabel: 'Innsbruck' },
                  { id: 'el-quote', type: 'quote', x: 51, y: 44, w: 42, h: 19, rotation: 0, zIndex: 3, text: 'Mountain air clears the mind.', style: 'serif' },
                  { id: 'el-note', type: 'note', x: 7, y: 66, w: 86, h: 24, rotation: 0, zIndex: 4, text: 'First warm evening in Tyrol.', fontScale: 1, variant: 'lined', showHeading: true },
                ],
              },
            ],
          }),
        },
      },
    ],
    scratchedCount: 2,
    underFoilCount: 0,
    cover: MOCK_COVER,
  };
}

function renderStudio(
  props: {
    initialTripId?: string | null;
    onNavigateToAtlas?: (countryCode?: string) => void;
  } = {}
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Harness() {
    const [controls, setControls] = React.useState<React.ReactNode>(null);
    return (
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <div data-testid="studio-header">{controls}</div>
          <Journal
            dataset={MOCK_DATASET}
            isDark={false}
            locale="en"
            initialTripId={props.initialTripId ?? null}
            onNavigateToAtlas={props.onNavigateToAtlas}
            onHeaderControlsChange={setControls}
            autoArrangeElements={autoArrangePageElements}
            buildRichKeepsakeDoc={buildRichKeepsakeChapterDocument}
          />
        </ToastProvider>
      </QueryClientProvider>
    );
  }

  return render(<Harness />);
}

describe('JournalStudio (clean-slate 2D book)', () => {
  beforeEach(() => {
    setAppLocale('en');
    localStorage.clear();
    const payload = makeJournalPayload();
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(payload);
    vi.spyOn(api.atlas, 'saveJournalChapter').mockResolvedValue({
      ...payload.trips[0].activeChapter!,
      revision: 2,
    });
    vi.spyOn(journalPlateRenderer, 'drawJournalMapPlate').mockImplementation(() => {});
    vi.spyOn(journalPlateRenderer, 'drawUnderFoilPageSheet').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('starts on unbranded closed hardcover with Overview & Sound removed and opens cleanly to Pages 1-2', async () => {
    renderStudio();

    const coverFront = await screen.findByTestId('journal-hardcover-front');
    expect(coverFront).toBeInTheDocument();
    expect(coverFront).toHaveTextContent('My Field Notes');

    const stage = screen.getByTestId('journal-book-stage');
    expect(stage.textContent ?? '').not.toMatch(/wegmarkerl/i);

    expect(screen.queryByTestId('journal-overview-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('journal-sound-toggle')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'g' });
    expect(screen.queryByTestId('journal-spread-overview')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Open journal/i })[0]);

    await waitFor(() => {
      expect(screen.getByTestId('journal-page-1-author')).toBeInTheDocument();
      expect(screen.getByTestId('journal-page-2-index')).toBeInTheDocument();
    });

    expect(screen.getByTestId('journal-book-stage').textContent ?? '').not.toMatch(/wegmarkerl/i);
  });

  it('renders golden-foiled interactive stamps for UnderFoil countries and vintage ink stamps for Scratched countries', async () => {
    const payload = makeJournalPayload();
    payload.trips[0].countries = [
      { code: 'IT', state: 'UnderFoil', isFirstVisit: true },
      { code: 'AT', state: 'Scratched', isFirstVisit: true },
    ];
    const doc = JSON.parse(payload.trips[0].activeChapter!.documentJson);
    doc.pages[0].elements.push({
      id: 'el-stamp',
      type: 'stamp',
      x: 56,
      y: 12,
      w: 36,
      h: 18,
      rotation: 0,
      zIndex: 5,
    });
    payload.trips[0].activeChapter!.documentJson = JSON.stringify(doc);
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(payload);

    const onNavigateToAtlas = vi.fn();
    renderStudio({ initialTripId: 'trip-at-1', onNavigateToAtlas });

    const foilStamp = await screen.findByTestId('journal-stamp-foil-IT');
    expect(foilStamp).toHaveAttribute('data-stamp-state', 'under-foil');
    expect(foilStamp.className).toContain('journal-gold-foil-stamp');

    const inkStamp = screen.getByTestId('journal-stamp-ink-AT');
    expect(inkStamp).toHaveAttribute('data-stamp-state', 'scratched');

    fireEvent.click(foilStamp);
    expect(onNavigateToAtlas).toHaveBeenCalledWith('IT');
  });

  it('supports Cover Design Mode with unified Undo/Redo and minimizing toolbox without exiting Design Mode', async () => {
    renderStudio();

    const stage = await screen.findByTestId('journal-book-stage');
    expect(stage).toHaveAttribute('data-book-preset', 'archival');

    fireEvent.click(await screen.findByTestId('journal-design-toggle'));
    expect(await screen.findByTestId('journal-design-toolbox')).toBeInTheDocument();
    expect(screen.getByTestId('journal-undo-button')).toBeInTheDocument();
    expect(screen.getByTestId('journal-redo-button')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /Field/i }));

    await waitFor(() => {
      expect(screen.getByTestId('journal-book-stage')).toHaveAttribute('data-book-preset', 'field');
    });

    fireEvent.click(screen.getByTestId('journal-undo-button'));
    await waitFor(() => {
      expect(screen.getByTestId('journal-book-stage')).toHaveAttribute('data-book-preset', 'archival');
    });

    fireEvent.click(screen.getByTestId('journal-redo-button'));
    await waitFor(() => {
      expect(screen.getByTestId('journal-book-stage')).toHaveAttribute('data-book-preset', 'field');
    });

    fireEvent.click(screen.getByTestId('journal-toolbox-minimize'));
    expect(screen.queryByTestId('journal-design-toolbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-toolbox-floating-handle')).toBeInTheDocument();
    expect(screen.getByTestId('journal-design-toggle')).toHaveTextContent('Done');

    fireEvent.click(screen.getByTestId('journal-toolbox-floating-handle'));
    expect(await screen.findByTestId('journal-design-toolbox')).toBeInTheDocument();
  });

  it('supports double-click quick note editing in Reading Mode without entering Design Mode', async () => {
    renderStudio({ initialTripId: 'trip-at-1' });

    const noteView = await screen.findByTestId('journal-note-surface-el-note');
    fireEvent.doubleClick(noteView);

    const textarea = await screen.findByTestId('journal-note-textarea-el-note');
    expect(textarea).toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: 'Quick memory added in reading mode!' } });
    fireEvent.blur(textarea);

    await waitFor(() => {
      expect(screen.getByTestId('journal-note-surface-el-note')).toHaveTextContent(
        'Quick memory added in reading mode!'
      );
    });
  });

  it('supports per-country stamps, composable sticky notes without heading, new elements, and no Left/Right toggle', async () => {
    renderStudio({ initialTripId: 'trip-at-1' });

    await waitFor(() => {
      expect(screen.getByText('Alpine Spring')).toBeInTheDocument();
    });

    fireEvent.click(await screen.findByTestId('journal-design-toggle'));
    const toolbox = await screen.findByTestId('journal-design-toolbox');
    expect(toolbox).toBeInTheDocument();
    expect(toolbox.textContent ?? '').not.toMatch(/Add to:/i);

    fireEvent.click(screen.getByTestId('journal-toolbox-stamp-style-wax-seal'));
    fireEvent.click(screen.getByTestId('journal-toolbox-stamp-AT'));
    fireEvent.click(screen.getByTestId('journal-toolbox-stamp-CH'));

    await waitFor(() => {
      expect(screen.getByTestId('journal-stamp-ink-AT')).toBeInTheDocument();
      expect(screen.getByTestId('journal-stamp-ink-CH')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('journal-toolbox-note-sticky'));

    await waitFor(() => {
      const stickyNotes = document.querySelectorAll('[data-note-variant="sticky"]');
      expect(stickyNotes.length).toBeGreaterThanOrEqual(1);
      expect(stickyNotes[0].getAttribute('data-note-heading')).toBe('false');
    });

    fireEvent.click(screen.getByTestId('journal-toolbox-tab-keepsakes'));
    fireEvent.click(screen.getByTestId('journal-toolbox-add-checklist'));
    fireEvent.click(screen.getByTestId('journal-toolbox-add-location-pin'));
    fireEvent.click(screen.getByTestId('journal-toolbox-add-divider'));
    fireEvent.click(screen.getByTestId('journal-toolbox-add-photo-strip'));

    await waitFor(() => {
      expect(document.querySelector('[data-testid^="journal-checklist-"]')).not.toBeNull();
      expect(document.querySelector('[data-testid^="journal-location-pin-"]')).not.toBeNull();
      expect(document.querySelector('[data-testid^="journal-divider-"]')).not.toBeNull();
      expect(document.querySelector('[data-testid^="journal-photo-strip-"]')).not.toBeNull();
    });

    const quoteEl = screen.getByTestId('journal-element-el-quote');
    fireEvent.pointerDown(quoteEl, { button: 0, clientX: 200, clientY: 200 });

    const portalToolbar = await screen.findByTestId('journal-element-portal-toolbar');
    expect(portalToolbar).toBeInTheDocument();
    expect(portalToolbar.className).toContain('w-max');
    expect(portalToolbar.className).toContain('whitespace-nowrap');

    fireEvent.click(screen.getByTestId('journal-toolbox-tab-page'));
    fireEvent.click(await screen.findByTestId('journal-auto-arrange-page'));
    fireEvent.click(screen.getByTestId('journal-auto-fill-chapter'));

    await waitFor(() => {
      expect(screen.getByTestId('journal-undo-button')).not.toBeDisabled();
    });
  });

  it('renders ReadOnlyJournalBook cleanly for shared journal links', () => {
    const payload = makeJournalPayload();
    const trip = payload.trips[0];
    const sharedJournal: SharedJournalDto = {
      tripId: trip.tripId,
      title: trip.title,
      startDate: trip.startDate,
      endDate: trip.endDate,
      isActive: false,
      currentDayNumber: null,
      days: trip.days ?? [],
      countries: trip.countries,
      stops: trip.stops,
      images: trip.images,
      schemaVersion: 1,
      documentJson: trip.activeChapter!.documentJson,
      cover: null,
      today: '2026-06-01',
      beginsOn: null,
    };

    render(
      <ReadOnlyJournalBook
        sharedJournal={sharedJournal}
        shareToken="tok-123"
        dataset={MOCK_DATASET}
        isDark={false}
        locale="en"
      />
    );

    const stage = screen.getByTestId('journal-book-stage');
    expect(stage).toBeInTheDocument();
    expect(stage).toHaveTextContent('Alpine Spring');
    expect(stage.textContent ?? '').not.toMatch(/wegmarkerl/i);
  });
});
