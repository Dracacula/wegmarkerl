import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '@/i18n';
import { ToastProvider } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type {
  JournalChapterDto,
  JournalResponseDto,
  SharedJournalDto,
} from '@/lib/types';
import type { CountriesDataset, CountryGeometry } from './countriesData';
import { serializeJournalDocument, type JournalDocumentV1 } from './journalDocument';
import * as plateRenderer from './journalPlateRenderer';
import { Journal, ReadOnlyJournalBook, type JournalProps } from './Journal';

function makeCountryGeom(
  code: string,
  bbox: [number, number, number, number]
): CountryGeometry {
  const [west, south, east, north] = bbox;
  const ring: [number, number][] = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
  return {
    code,
    bbox,
    mainlandBbox: bbox,
    label: [(west + east) / 2, (south + north) / 2],
    polygons: [
      {
        mainland: true,
        countsForProgress: true,
        bbox,
        rings: [ring],
      },
    ],
  };
}

function makeDataset(): CountriesDataset {
  const countries = [
    makeCountryGeom('AT', [9.5, 46.4, 17.2, 49.0]),
    makeCountryGeom('DE', [5.9, 47.3, 15.0, 55.1]),
    makeCountryGeom('IT', [6.6, 36.6, 18.5, 47.1]),
  ];
  return {
    version: 1,
    source: 'test',
    countries,
    byCode: new Map(countries.map((c) => [c.code, c])),
  };
}

function makeSampleDoc(noteText = 'Sunny mountain views'): JournalDocumentV1 {
  return {
    version: 1,
    generatedDayKeys: ['intro'],
    pages: [
      {
        id: 'p-left',
        dayId: 'day-1',
        dayNumber: 1,
        elements: [
          {
            id: 'el-map',
            type: 'map',
            x: 8,
            y: 12,
            w: 84,
            h: 52,
            rotation: 0,
            zIndex: 1,
            style: 'taped',
          },
          {
            id: 'el-stamp',
            type: 'stamp',
            x: 56,
            y: 56,
            w: 34,
            h: 18,
            rotation: -2,
            zIndex: 2,
          },
        ],
      },
      {
        id: 'p-right',
        dayId: 'day-1',
        dayNumber: 1,
        elements: [
          {
            id: 'el-stops',
            type: 'stops',
            x: 8,
            y: 16,
            w: 50,
            h: 30,
            rotation: 0,
            zIndex: 1,
            scope: 'all',
          },
          {
            id: 'el-gallery',
            type: 'gallery',
            x: 60,
            y: 16,
            w: 32,
            h: 28,
            rotation: 0,
            zIndex: 2,
            scope: 'all',
          },
          {
            id: 'el-note',
            type: 'note',
            x: 8,
            y: 52,
            w: 84,
            h: 32,
            rotation: 0,
            zIndex: 3,
            text: noteText,
            fontScale: 1.0,
          },
        ],
      },
    ],
  };
}

function makeChapter(
  tripId: string,
  overrides: Partial<JournalChapterDto> = {}
): JournalChapterDto {
  return {
    id: overrides.id ?? `ch-${tripId}`,
    tripId,
    isShared: overrides.isShared ?? false,
    ownerUserId: overrides.ownerUserId !== undefined ? overrides.ownerUserId : 'user-1',
    schemaVersion: 1,
    documentJson:
      overrides.documentJson ?? serializeJournalDocument(makeSampleDoc()),
    revision: overrides.revision ?? 1,
    canEdit: overrides.canEdit ?? true,
    updatedByUserId: overrides.updatedByUserId ?? null,
    updatedByDisplayName: overrides.updatedByDisplayName ?? null,
    createdAt: '2026-05-01T10:00:00Z',
    updatedAt: '2026-05-01T10:00:00Z',
  };
}

function makeJournalResponse(
  overrides: Partial<JournalResponseDto> = {}
): JournalResponseDto {
  return {
    scratchedCount: 2,
    underFoilCount: 1,
    trips: [
      {
        tripId: 'trip-1',
        title: 'Alpine Spring',
        startDate: '2025-05-01',
        endDate: '2025-05-05',
        countries: [
          { code: 'AT', state: 'Scratched', isFirstVisit: true },
          { code: 'DE', state: 'Scratched', isFirstVisit: false },
        ],
        stops: [
          {
            stopId: 's1',
            dayId: 'day-1',
            dayNumber: 1,
            title: 'Vienna',
            countryCode: 'AT',
            latitude: 48.2,
            longitude: 16.37,
          },
          {
            stopId: 's2',
            dayId: 'day-1',
            dayNumber: 1,
            title: 'Munich',
            countryCode: 'DE',
            latitude: 48.13,
            longitude: 11.58,
          },
        ],
        note: 'Sunny mountain views',
        imageAttachmentIds: ['img-1'],
        images: [{ id: 'img-1', label: 'Hallstatt lake', dayId: 'day-1' }],
        canUploadPhotos: true,
        isActive: false,
        days: [
          {
            dayId: 'day-1',
            dayNumber: 1,
            kind: 'Day',
            date: '2025-05-01',
            title: 'Day 1',
          },
        ],
        role: 'Owner',
        sharedJournalEnabled: false,
        useSharedJournal: null,
        activeChapter: makeChapter('trip-1'),
      },
      {
        tripId: 'trip-2',
        title: 'Dolomites Escape',
        startDate: '2025-09-10',
        endDate: '2025-09-14',
        countries: [{ code: 'IT', state: 'UnderFoil', isFirstVisit: true }],
        stops: [
          {
            stopId: 's3',
            dayId: 'day-2-1',
            dayNumber: 1,
            title: 'Bolzano',
            countryCode: 'IT',
            latitude: 46.5,
            longitude: 11.35,
          },
        ],
        note: 'Espresso in Bolzano',
        imageAttachmentIds: [],
        images: [],
        canUploadPhotos: true,
        isActive: true,
        role: 'Owner',
        sharedJournalEnabled: false,
        useSharedJournal: null,
        activeChapter: makeChapter('trip-2', {
          documentJson: serializeJournalDocument(
            makeSampleDoc('Espresso in Bolzano')
          ),
        }),
      },
    ],
    ...overrides,
  };
}

function renderJournal(
  props: Partial<JournalProps> = {},
  queryClient?: QueryClient
) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  const onScratchCountry = props.onScratchCountry ?? vi.fn();
  const onBackToMap = props.onBackToMap ?? vi.fn();

  const utils = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Journal
          dataset={makeDataset()}
          isDark={false}
          locale="en"
          reducedMotion={true}
          onScratchCountry={onScratchCountry}
          onBackToMap={onBackToMap}
          {...props}
        />
      </ToastProvider>
    </QueryClientProvider>
  );

  return { ...utils, client, onScratchCountry, onBackToMap };
}

beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;

      constructor(type: string, params: PointerEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 1;
        this.pointerType = params.pointerType ?? 'mouse';
      }
    }
    Object.defineProperty(globalThis, 'PointerEvent', {
      configurable: true,
      writable: true,
      value: MockPointerEvent,
    });
  }
});

describe('Journal scrapbook', () => {
  beforeEach(() => {
    setAppLocale('en');
    vi.spyOn(plateRenderer, 'drawJournalMapPlate').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens directly to initialTripId without a flip animation and renders First Visit vs Repeat Visit stamps', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1', reducedMotion: false });

    await waitFor(() => {
      expect(screen.getByText('Alpine Spring')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('journal-turning-flap')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 6'
    );

    const firstStamp = document.querySelector('[data-stamp-kind="first"]');
    const repeatStamp = document.querySelector('[data-stamp-kind="repeat"]');
    expect(firstStamp).not.toBeNull();
    expect(repeatStamp).not.toBeNull();
    expect(firstStamp?.textContent).toContain('First visit');
    expect(firstStamp?.textContent).toContain('Austria');
    expect(repeatStamp?.textContent).toContain('Germany');
  });

  it('opens under-foil trips straight into their scrapbook chapter without blocking overlay, with a quiet scratch pill', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    const { onScratchCountry } = renderJournal({ initialTripId: 'trip-2' });

    await waitFor(() => {
      expect(screen.getByText('Dolomites Escape')).toBeInTheDocument();
    });

    // Scrapbook content is immediately visible and not blocked by an under-foil sheet
    expect(screen.queryByTestId('journal-under-foil-sheet')).not.toBeInTheDocument();
    expect(screen.getByText('Espresso in Bolzano')).toBeInTheDocument();

    // No under-foil / scratch badge inside the travel journal toolbar
    expect(
      screen.queryByRole('button', { name: /Scratch Italy on the globe/i })
    ).not.toBeInTheDocument();
    expect(onScratchCountry).not.toHaveBeenCalled();
  });

  it('closes into hardcover book, opens cover editor, saves cover customization, and re-opens book', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const saveCoverSpy = vi
      .spyOn(api.atlas, 'saveJournalCover')
      .mockImplementation(async (body) => ({
        ...body,
        updatedAt: '2026-06-15T12:00:00Z',
      }));

    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    // Close the book
    fireEvent.click(screen.getByRole('button', { name: 'Close book' }));
    expect(screen.getByTestId('journal-closed-book')).toBeInTheDocument();

    // Open cover editor
    fireEvent.click(screen.getByRole('button', { name: 'Design cover' }));
    expect(screen.getByTestId('journal-cover-editor')).toBeInTheDocument();

    // Change color and title
    fireEvent.click(screen.getByRole('button', { name: 'Burgundy' }));
    fireEvent.change(screen.getByLabelText('Book cover title'), {
      target: { value: 'Our Grand Atlas' },
    });
    expect(screen.getByText('Our Grand Atlas')).toBeInTheDocument();

    await waitFor(() => {
      expect(saveCoverSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          coverColor: 'burgundy',
          title: 'Our Grand Atlas',
        })
      );
    });

    // Re-open the book
    fireEvent.click(screen.getByRole('button', { name: 'Open book' }));
    expect(screen.getByTestId('journal-book')).toBeInTheDocument();
  });

  it('shows upcoming trips in the index and jumps back to index with Back to index button', async () => {
    const payload = makeJournalResponse();
    payload.trips.push({
      tripId: 'trip-upcoming',
      title: 'Japan Autumn',
      startDate: '2027-10-01',
      endDate: '2027-10-12',
      countries: [{ code: 'JP', state: 'Planned', isFirstVisit: true }],
      stops: [{ stopId: 's-jp', title: 'Kyoto', countryCode: 'JP', latitude: 35.01, longitude: 135.76 }],
      note: '',
      imageAttachmentIds: [],
      images: [],
      canUploadPhotos: true,
      isActive: false,
      isUpcoming: true,
      role: 'Owner',
      activeChapter: makeChapter('trip-upcoming'),
    });
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(payload);

    renderJournal();
    await screen.findByText('Japan Autumn');
    expect(screen.getByText('Upcoming')).toBeInTheDocument();

    // Jump straight to upcoming trip
    fireEvent.click(screen.getByRole('button', { name: /Japan Autumn/i }));
    await waitFor(() => {
      expect(screen.getByTestId('journal-back-to-index')).toBeInTheDocument();
    });

    // Jump back to Index
    fireEvent.click(screen.getByTestId('journal-back-to-index'));
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent('Contents');
    });
  });

  it('opens Quick Add context menu on right-click outside Design Mode and hides it in Design Mode', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    const spreadCanvas = screen.getByTestId('journal-spread-canvas-p-left');
    fireEvent.contextMenu(spreadCanvas, { clientX: 200, clientY: 220 });
    expect(screen.getByTestId('journal-quick-add-context-menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Add note here' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Insert photo here' })).toBeInTheDocument();

    // Entering Design mode closes and disables Quick Add context menu
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.queryByTestId('journal-quick-add-context-menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quick add/i })).not.toBeInTheDocument();
    fireEvent.contextMenu(spreadCanvas, { clientX: 200, clientY: 220 });
    expect(screen.queryByTestId('journal-quick-add-context-menu')).not.toBeInTheDocument();
  });

  it('asks for confirmation before deleting an occupied page in Design mode', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete page' }));

    expect(screen.getByText('Delete page?')).toBeInTheDocument();
  });

  it('enters Design mode, enforces 1/1 Map and Stamp caps, adds a note, supports undo, and saves on Done', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const saveSpy = vi
      .spyOn(api.atlas, 'saveJournalChapter')
      .mockImplementation(async (tripId, body) =>
        makeChapter(tripId, {
          id: body.chapterId,
          revision: body.expectedRevision + 1,
          documentJson: body.documentJson,
        })
      );

    renderJournal({ initialTripId: 'trip-1' });

    await waitFor(() => {
      expect(screen.getByText('Alpine Spring')).toBeInTheDocument();
    });

    // Enter Design mode
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));

    // Toolbox appears with Map (1/1) and Stamp (1/1) disabled
    const mapBtn = screen.getByRole('button', { name: /^Map\s*\(1\/1\)/i });
    const stampBtn = screen.getByRole('button', { name: /^Stamp\s*\(1\/1\)/i });
    expect(mapBtn).toBeDisabled();
    expect(stampBtn).toBeDisabled();

    // Add a new note field
    const noteFieldBtn = screen.getByRole('button', { name: /^Note field$/i });
    fireEvent.click(noteFieldBtn);

    // Undo button becomes enabled
    const undoBtn = screen.getByRole('button', { name: 'Undo' });
    expect(undoBtn).not.toBeDisabled();

    // Click Done to flush save immediately and leave Design mode
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
    expect(saveSpy).toHaveBeenCalledWith(
      'trip-1',
      expect.objectContaining({
        chapterId: 'ch-trip-1',
        expectedRevision: 1,
      })
    );
  });

  it('shows non-destructive 409 conflict banner and allows loading latest or overwriting', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const latestDoc = makeSampleDoc('Updated by co-editor Lena');
    const latestChapter = makeChapter('trip-1', {
      revision: 4,
      updatedByDisplayName: 'Lena',
      documentJson: serializeJournalDocument(latestDoc),
    });

    vi.spyOn(api.atlas, 'saveJournalChapter').mockRejectedValueOnce(
      new ApiError(409, 'Revision conflict', undefined, { latestChapter })
    );

    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add blank page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    const conflictBanner = await screen.findByTestId('journal-conflict-banner');
    expect(conflictBanner.textContent).toContain('Lena');

    fireEvent.click(screen.getByRole('button', { name: 'Load latest' }));

    await waitFor(() => {
      expect(screen.queryByTestId('journal-conflict-banner')).not.toBeInTheDocument();
      expect(screen.getByText('Updated by co-editor Lena')).toBeInTheDocument();
    });
  });

  it('shows Editor opt-in banner when sharedJournalEnabled and useSharedJournal is null', async () => {
    const payload = makeJournalResponse();
    payload.trips[0].role = 'Editor';
    payload.trips[0].sharedJournalEnabled = true;
    payload.trips[0].useSharedJournal = null;
    payload.trips[0].ownerDisplayName = 'Alex';

    vi.spyOn(api.atlas, 'journal').mockResolvedValue(payload);
    const membershipSpy = vi
      .spyOn(api.atlas, 'updateJournalMembership')
      .mockResolvedValue({
        tripId: 'trip-1',
        sharedJournalEnabled: true,
        useSharedJournal: true,
        activeChapter: makeChapter('trip-1', { isShared: true, ownerUserId: null }),
      });

    renderJournal({ initialTripId: 'trip-1' });
    const banner = await screen.findByTestId('journal-editor-optin-banner');
    expect(banner.textContent).toContain('Alex');

    fireEvent.click(screen.getByRole('button', { name: 'Join shared chapter' }));

    await waitFor(() => {
      expect(membershipSpy).toHaveBeenCalledWith('trip-1', {
        useSharedJournal: true,
      });
    });
  });

  it('hides Design and Quick Add controls for Viewers (canEdit: false)', async () => {
    const payload = makeJournalResponse();
    payload.trips[0].role = 'Viewer';
    payload.trips[0].canUploadPhotos = false;
    payload.trips[0].activeChapter = makeChapter('trip-1', { canEdit: false });

    vi.spyOn(api.atlas, 'journal').mockResolvedValue(payload);
    renderJournal({ initialTripId: 'trip-1' });

    await screen.findByText('Alpine Spring');
    expect(screen.queryByRole('button', { name: 'Design' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quick add/i })).not.toBeInTheDocument();
  });

  it('handles keyboard ArrowRight/ArrowLeft page turns and ignores defaultPrevented events', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    renderJournal({ initialTripId: 'trip-1' });

    await screen.findByText('Alpine Spring');
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 6'
    );

    const prevented = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 6'
    );

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Dolomites Escape, page 5 of 6'
      );
    });

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Alpine Spring, page 3 of 6'
      );
    });
  });

  it('mounts turning flap and sweeping cast shadow during animated flips and settles after 680ms', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    renderJournal({ initialTripId: 'trip-1', reducedMotion: false });

    await screen.findByText('Alpine Spring');

    vi.useFakeTimers();
    fireEvent.click(screen.getAllByRole('button', { name: 'Next page' })[0]);

    expect(screen.getByTestId('journal-turning-flap')).toBeInTheDocument();
    expect(screen.getByTestId('journal-flip-cast')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(700);
    });

    expect(screen.queryByTestId('journal-turning-flap')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Dolomites Escape, page 5 of 6'
    );
  });

  it('renders ReadOnlyJournalBook cleanly for public share tokens with photo Lightbox', () => {
    const sharedJournal: SharedJournalDto = {
      tripId: 'trip-share-1',
      title: 'Shared Alps',
      startDate: '2026-06-01',
      endDate: '2026-06-04',
      isActive: false,
      currentDayNumber: null,
      days: [
        {
          dayId: 'd1',
          dayNumber: 1,
          kind: 'Day',
          date: '2026-06-01',
          title: 'Day 1',
        },
      ],
      countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
      stops: [
        {
          stopId: 's1',
          dayId: 'd1',
          dayNumber: 1,
          title: 'Innsbruck',
          countryCode: 'AT',
          latitude: 47.26,
          longitude: 11.4,
        },
      ],
      images: [{ id: 'img-share-1', label: 'Nordkette peak', dayId: 'd1' }],
      schemaVersion: 1,
      documentJson: serializeJournalDocument(makeSampleDoc('Amazing ridge walk')),
    };

    render(
      <ReadOnlyJournalBook
        sharedJournal={sharedJournal}
        shareToken="tok-xyz"
        dataset={makeDataset()}
        isDark={false}
        locale="en"
      />
    );

    expect(screen.getByTestId('shared-journal-book')).toBeInTheDocument();
    expect(screen.getByText('Shared Alps')).toBeInTheDocument();
    expect(screen.getByText('Amazing ridge walk')).toBeInTheDocument();

    // Photo URL includes the share token
    const img = screen.getByRole('img', { name: 'Nordkette peak' });
    expect(img.getAttribute('src')).toContain('/api/shares/tok-xyz/attachments/img-share-1');

    // No editing controls exist in public view
    expect(screen.queryByRole('button', { name: 'Design' })).not.toBeInTheDocument();
  });
});
