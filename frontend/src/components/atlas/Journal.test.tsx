import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '@/i18n';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import type { AttachmentDto, JournalResponseDto } from '@/lib/types';
import type { CountriesDataset, CountryGeometry } from './countriesData';
import * as plateRenderer from './journalPlateRenderer';
import { Journal, type JournalProps } from './Journal';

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
    makeCountryGeom('NO', [4.5, 58.0, 31.1, 71.2]),
  ];
  return {
    version: 1,
    source: 'test',
    countries,
    byCode: new Map(countries.map((c) => [c.code, c])),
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
          { title: 'Vienna', countryCode: 'AT', latitude: 48.2, longitude: 16.37 },
          { title: 'Munich', countryCode: 'DE', latitude: 48.13, longitude: 11.58 },
        ],
        note: 'Sunny mountain views',
        imageAttachmentIds: ['img-1'],
        images: [{ id: 'img-1', label: 'Hallstatt lake' }],
        canUploadPhotos: true,
      },
      {
        tripId: 'trip-2',
        title: 'Dolomites Escape',
        startDate: '2025-09-10',
        endDate: '2025-09-14',
        countries: [{ code: 'IT', state: 'UnderFoil', isFirstVisit: true }],
        stops: [
          { title: 'Bolzano', countryCode: 'IT', latitude: 46.5, longitude: 11.35 },
        ],
        note: 'Secret Italian note',
        imageAttachmentIds: [],
        images: [],
        canUploadPhotos: true,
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

describe('Journal', () => {
  beforeEach(() => {
    setAppLocale('en');
    vi.spyOn(plateRenderer, 'drawJournalMapPlate').mockImplementation(() => {});
    vi.spyOn(plateRenderer, 'drawUnderFoilPageSheet').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens directly to initialTripId map page without a flip animation and renders distinct First Visit vs Repeat Visit stamps', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1', reducedMotion: false });

    await waitFor(() => {
      expect(screen.getByText('Alpine Spring')).toBeInTheDocument();
    });

    // No turning flap when opening directly from globe stamp
    expect(screen.queryByTestId('journal-turning-flap')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );

    // First visit vs repeat visit stamps have distinct markup and classes
    const firstStamp = document.querySelector('[data-stamp-kind="first"]');
    const repeatStamp = document.querySelector('[data-stamp-kind="repeat"]');
    expect(firstStamp).not.toBeNull();
    expect(repeatStamp).not.toBeNull();
    expect(firstStamp?.className).toContain('journal-stamp-first');
    expect(firstStamp?.textContent).toContain('First visit');
    expect(firstStamp?.textContent).toContain('Austria');
    expect(repeatStamp?.className).toContain('journal-stamp-repeat');
    expect(repeatStamp?.textContent).not.toContain('First visit');
    expect(repeatStamp?.textContent).toContain('Germany');
  });

  it('enforces horizontal swipe rules: touch anywhere turns, mouse inside textarea does not turn, corners ignored by swipe', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1' });

    const textarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });
    const pagesEl = screen.getByTestId('journal-pages');

    // Mouse swipe starting inside textarea must NOT turn the page
    fireEvent.pointerDown(textarea, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 400,
      clientY: 300,
    });
    fireEvent.pointerUp(pagesEl, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 250,
      clientY: 302,
    });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );

    // Swipe starting inside a corner button must NOT trigger swipe turn
    const nextCorner = screen.getByRole('button', { name: 'Next page' });
    fireEvent.pointerDown(nextCorner, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 460,
      clientY: 610,
    });
    fireEvent.pointerUp(pagesEl, {
      pointerId: 2,
      pointerType: 'touch',
      clientX: 300,
      clientY: 610,
    });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );

    // Touch swipe starting inside textarea DOES turn forward to the photos spread
    fireEvent.pointerDown(textarea, {
      pointerId: 3,
      pointerType: 'touch',
      clientX: 400,
      clientY: 300,
    });
    fireEvent.pointerUp(pagesEl, {
      pointerId: 3,
      pointerType: 'touch',
      clientX: 240,
      clientY: 305,
    });

    await waitFor(() => {
      expect(screen.getByText('Photos from this trip')).toBeInTheDocument();
    });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 5 of 8'
    );
  });

  it('handles native touch swipes over the notes textarea without letting the browser cancel them', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1' });
    const textarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });

    // Vertical touch drag inside textarea must NOT call preventDefault (preserves scrolling)
    act(() => {
      fireEvent.touchStart(textarea, {
        touches: [{ identifier: 1, clientX: 200, clientY: 300 }],
      });
    });
    const verticalMove = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(verticalMove, 'touches', {
      value: [{ identifier: 1, clientX: 204, clientY: 220 }],
    });
    act(() => {
      textarea.dispatchEvent(verticalMove);
    });
    expect(verticalMove.defaultPrevented).toBe(false);
    act(() => {
      fireEvent.touchEnd(window, {
        changedTouches: [{ identifier: 1, clientX: 204, clientY: 220 }],
      });
    });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );

    // Horizontal touch swipe starting inside focused textarea calls preventDefault, blurs, and turns page
    act(() => {
      textarea.focus();
    });
    expect(document.activeElement).toBe(textarea);

    act(() => {
      fireEvent.touchStart(textarea, {
        touches: [{ identifier: 2, clientX: 320, clientY: 300 }],
      });
    });
    const horizontalMove = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(horizontalMove, 'touches', {
      value: [{ identifier: 2, clientX: 270, clientY: 305 }],
    });
    act(() => {
      textarea.dispatchEvent(horizontalMove);
    });
    expect(horizontalMove.defaultPrevented).toBe(true);

    act(() => {
      fireEvent.touchEnd(window, {
        changedTouches: [{ identifier: 2, clientX: 180, clientY: 306 }],
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Photos from this trip')).toBeInTheDocument();
    });
    expect(document.activeElement).not.toBe(textarea);
  });

  it('enforces keyboard rules: ArrowRight/ArrowLeft turn pages unless focus is inside textarea', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1' });

    const textarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });

    // Focus textarea: ArrowRight/ArrowLeft must NOT turn pages
    act(() => {
      textarea.focus();
    });
    fireEvent.keyDown(textarea, { key: 'ArrowRight' });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );

    // Blur textarea: ArrowRight turns forward, ArrowLeft turns backward
    act(() => {
      textarea.blur();
    });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Alpine Spring, page 5 of 8'
      );
    });

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Alpine Spring, page 3 of 8'
      );
    });
  });

  it('gates under-foil trips: shows gold CTA calling onScratchCountry, marks underlying content inert, and still allows corner/swipe turns', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    const { onScratchCountry } = renderJournal({ initialTripId: 'trip-2' });

    const scratchButtons = await screen.findAllByRole('button', {
      name: /Dolomites Escape.*Still under foil.*Scratch Italy on the globe/i,
    });
    expect(scratchButtons.length).toBe(2);

    // Nothing underneath the gold is focusable or editable
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    const inertWrappers = document.querySelectorAll('[inert][aria-hidden="true"]');
    expect(inertWrappers.length).toBeGreaterThanOrEqual(2);

    // Clicking the gold CTA invokes onScratchCountry('IT')
    fireEvent.click(scratchButtons[0]);
    expect(onScratchCountry).toHaveBeenCalledTimes(1);
    expect(onScratchCountry).toHaveBeenCalledWith('IT');

    // Folded corner button still turns away from the under-foil spread
    const prevCorner = screen.getByRole('button', { name: 'Previous page' });
    fireEvent.click(prevCorner);
    await waitFor(() => {
      expect(screen.getByText('Photos from this trip')).toBeInTheDocument();
    });

    // Touch swipe forward back to under-foil, then swipe back out
    const pagesEl = screen.getByTestId('journal-pages');
    fireEvent.pointerDown(pagesEl, {
      pointerId: 10,
      pointerType: 'touch',
      clientX: 500,
      clientY: 260,
    });
    fireEvent.pointerUp(pagesEl, {
      pointerId: 10,
      pointerType: 'touch',
      clientX: 300,
      clientY: 262,
    });
    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: /Scratch Italy on the globe/i }).length
      ).toBe(2);
    });

    // Immediately clicking after swipe is suppressed
    fireEvent.click(
      screen.getAllByRole('button', { name: /Scratch Italy on the globe/i })[0]
    );
    expect(onScratchCountry).toHaveBeenCalledTimes(1);
  });

  it('hides all "Add photo" controls for Viewers and uploads Trip Image attachments for Editors', async () => {
    const viewerResponse = makeJournalResponse({
      trips: [
        {
          tripId: 'trip-viewer-1',
          title: 'Viewer No Photos',
          startDate: '2025-03-01',
          endDate: '2025-03-03',
          countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Graz', countryCode: 'AT', latitude: 47.07, longitude: 15.44 }],
          note: '',
          imageAttachmentIds: [],
          images: [],
          canUploadPhotos: false,
        },
        {
          tripId: 'trip-viewer-2',
          title: 'Viewer With Photos',
          startDate: '2025-04-01',
          endDate: '2025-04-03',
          countries: [{ code: 'DE', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Berlin', countryCode: 'DE', latitude: 52.52, longitude: 13.4 }],
          note: '',
          imageAttachmentIds: ['img-v1'],
          images: [{ id: 'img-v1', label: 'Brandenburg' }],
          canUploadPhotos: false,
        },
      ],
    });

    vi.spyOn(api.atlas, 'journal').mockResolvedValue(viewerResponse);
    const { unmount } = renderJournal({ initialTripId: 'trip-viewer-1' });

    await screen.findByText('Viewer No Photos');
    expect(screen.queryByRole('button', { name: /Add photo/i })).not.toBeInTheDocument();

    // Advance to trip-viewer-2 photos spread
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Viewer With Photos');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Photos from this trip');
    expect(screen.queryByRole('button', { name: /Add photo/i })).not.toBeInTheDocument();
    unmount();

    // Editor view with canUploadPhotos: true
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const uploadSpy = vi.spyOn(api.attachments, 'upload').mockResolvedValue({
      id: 'img-new',
      ownerType: 'Trip',
      ownerId: 'trip-1',
      kind: 'Image',
      label: 'sunset-peak',
      fileName: 'sunset-peak.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 1234,
      createdAt: '2025-05-05T12:00:00Z',
    } as AttachmentDto);

    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Photos from this trip');

    expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument();
    const fileInput = screen.getByLabelText('Add photo') as HTMLInputElement;
    const file = new File(['pixels'], 'sunset-peak.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    expect(uploadSpy).toHaveBeenCalledWith('trip-1', {
      ownerType: 'Trip',
      ownerId: 'trip-1',
      kind: 'Image',
      label: 'sunset-peak',
      file,
    });
  });

  it('debounces journal note saving and flushes on blur', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const saveNoteSpy = vi
      .spyOn(api.atlas, 'saveJournalNote')
      .mockResolvedValue(undefined);

    renderJournal({ initialTripId: 'trip-1' });

    const textarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });

    vi.useFakeTimers();

    fireEvent.change(textarea, { target: { value: 'Updated alpine memory' } });
    expect(saveNoteSpy).not.toHaveBeenCalled();

    // Advance 699ms: still debouncing
    await act(async () => {
      vi.advanceTimersByTime(699);
    });
    expect(saveNoteSpy).not.toHaveBeenCalled();

    // Advance 1ms (700ms total): save fires
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(saveNoteSpy).toHaveBeenCalledTimes(1);
    expect(saveNoteSpy).toHaveBeenCalledWith('trip-1', 'Updated alpine memory');

    // Second edit flushed immediately on blur
    fireEvent.change(textarea, { target: { value: 'Flushed on blur' } });
    await act(async () => {
      fireEvent.blur(textarea);
      await Promise.resolve();
    });
    expect(saveNoteSpy).toHaveBeenCalledTimes(2);
    expect(saveNoteSpy).toHaveBeenLastCalledWith('trip-1', 'Flushed on blur');
  });

  it('renders Contents with gold strip on under-foil trips, omits the bottom Trips footer bar, and jumps to selected trip', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal();

    // Starts on Title + Contents spread
    await screen.findByText('Travel journal');
    const positionEl = screen.getByTestId('journal-position');
    expect(positionEl).toHaveTextContent('Contents');
    expect(positionEl).toHaveClass('sr-only');

    // Bottom Trips quickswitch button is removed
    expect(screen.queryByRole('button', { name: 'Trips' })).not.toBeInTheDocument();

    // Verify under-foil trip has gold strip in Contents
    const goldStrips = document.querySelectorAll('.journal-gold-strip');
    expect(goldStrips.length).toBeGreaterThanOrEqual(1);
    expect(goldStrips[0].textContent).toContain('Dolomites Escape');

    // Jump to Dolomites Escape via the Contents page
    const targetBtn = screen.getByRole('button', { name: /Dolomites Escape/i });
    fireEvent.click(targetBtn);

    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: /Scratch Italy on the globe/i }).length
      ).toBe(2);
    });
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Dolomites Escape, page 7 of 8'
    );
  });

  it('scales the journal book above 1x to fill large viewports and switches to single mode on narrow viewports', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    let resizeCallback: ResizeObserverCallback | null = null;
    const originalResizeObserver = globalThis.ResizeObserver;

    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: MockResizeObserver,
    });

    try {
      renderJournal();
      await screen.findByText('Travel journal');

      const fitEl = screen.getByTestId('journal-fit');
      expect(resizeCallback).not.toBeNull();

      // Large desktop container (1600x1000) should scale book up above 1.0
      act(() => {
        resizeCallback!(
          [
            {
              target: fitEl,
              contentRect: { width: 1600, height: 1000 } as DOMRectReadOnly,
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver
        );
      });

      const book = screen.getByTestId('journal-book');
      const scaleBox = screen.getByTestId('journal-scale-box');
      const largeScale = Number(book.getAttribute('data-scale'));
      expect(book).toHaveAttribute('data-mode', 'spread');
      expect(largeScale).toBeGreaterThan(1);
      expect(book.style.transform).toBe(`scale(${largeScale})`);
      expect(Number.parseInt(scaleBox.style.width, 10)).toBeGreaterThan(984);
      expect(Number.parseInt(scaleBox.style.height, 10)).toBeGreaterThan(664);

      // Narrow phone container (420x740) should switch to full-bleed single-page mode
      act(() => {
        resizeCallback!(
          [
            {
              target: fitEl,
              contentRect: { width: 420, height: 740 } as DOMRectReadOnly,
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver
        );
      });

      expect(book).toHaveAttribute('data-mode', 'single');
      expect(book).toHaveAttribute('data-scale', '1');
      expect(book.style.transform).toBe('');
      expect(scaleBox.style.width).toBe('100%');
      expect(scaleBox.style.height).toBe('100%');
    } finally {
      Object.defineProperty(globalThis, 'ResizeObserver', {
        configurable: true,
        writable: true,
        value: originalResizeObserver,
      });
    }
  });

  it('mounts turning flap and sweeping cast shadow during animated flips and settles after 680ms', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1', reducedMotion: false });
    await screen.findByText('Alpine Spring');

    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(screen.getByTestId('journal-turning-flap')).toBeInTheDocument();
    expect(screen.getByTestId('journal-flip-cast')).toBeInTheDocument();

    // Still mid-turn at 600ms (spread duration is 680ms)
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('journal-turning-flap')).toBeInTheDocument();

    // Completes at 680ms
    await act(async () => {
      vi.advanceTimersByTime(80);
    });
    expect(screen.queryByTestId('journal-turning-flap')).not.toBeInTheDocument();
    expect(screen.queryByTestId('journal-flip-cast')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 5 of 8'
    );
  });

  it('keeps textarea mounted and focused when typing char 1 on an initially empty Notes page', async () => {
    const emptyNoteResponse = makeJournalResponse({
      trips: [
        {
          tripId: 'trip-empty-notes',
          title: 'Empty Notes Trip',
          startDate: '2025-06-01',
          endDate: '2025-06-04',
          countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Salzburg', countryCode: 'AT', latitude: 47.8, longitude: 13.05 }],
          note: '',
          imageAttachmentIds: ['img-1'],
          images: [{ id: 'img-1', label: 'Old town' }],
          canUploadPhotos: true,
        },
      ],
    });
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(emptyNoteResponse);
    vi.spyOn(api.atlas, 'saveJournalNote').mockResolvedValue(undefined);

    renderJournal({ initialTripId: 'trip-empty-notes' });

    await screen.findByText('Empty Notes Trip');
    // Move from Map+Story (pages 3-4) to Photos+Notes (pages 5-6)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('More notes');

    const textarea = screen.getByRole('textbox', {
      name: 'Journal notes for Empty Notes Trip',
    }) as HTMLTextAreaElement;

    act(() => {
      textarea.focus();
    });
    expect(document.activeElement).toBe(textarea);

    fireEvent.change(textarea, { target: { value: 'A' } });

    const textareaAfter = screen.getByRole('textbox', {
      name: 'Journal notes for Empty Notes Trip',
    }) as HTMLTextAreaElement;
    expect(textareaAfter).toBe(textarea);
    expect(document.activeElement).toBe(textarea);
    expect(textareaAfter.value).toBe('A');
  });

  it('does not duplicate overflowText on a padding Notes page', async () => {
    const overflowMarker = 'UNIQUE_OVERFLOW_TAIL_MARKER_991';
    const longNote = Array.from(
      { length: 20 },
      (_, idx) => `Line ${idx + 1}: scenic alpine railway memory across the pass`
    ).join('\n') + `\n${overflowMarker}`;

    const twoPhotoPagesResponse = makeJournalResponse({
      trips: [
        {
          tripId: 'trip-padding',
          title: 'Long Photo Trip',
          startDate: '2025-07-01',
          endDate: '2025-07-10',
          countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Innsbruck', countryCode: 'AT', latitude: 47.26, longitude: 11.4 }],
          note: longNote,
          imageAttachmentIds: ['p1', 'p2', 'p3', 'p4'],
          images: [
            { id: 'p1', label: 'Photo 1' },
            { id: 'p2', label: 'Photo 2' },
            { id: 'p3', label: 'Photo 3' },
            { id: 'p4', label: 'Photo 4' },
          ],
          canUploadPhotos: true,
        },
      ],
    });
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(twoPhotoPagesResponse);

    // Trip pages: Map(3), Story(4), Photos1(5), Photos2(6), Notes[isPadding:false](7), Notes[isPadding:true](8)
    renderJournal({ initialTripId: 'trip-padding' });
    await screen.findByText('Long Photo Trip');

    // Step to Photos1+Photos2 (5-6), then to Notes+PaddingNotes (7-8)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findAllByText('Photos from this trip');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() => {
      expect(screen.getAllByText('More notes')).toHaveLength(2);
    });

    // Overflow text must appear only once (on the non-padding page), never duplicated on padding.
    expect(screen.getAllByText(new RegExp(overflowMarker))).toHaveLength(1);
    expect(screen.getByText('There is room for more')).toBeInTheDocument();
  });

  it('does not swallow clicks during the first 350ms after mount', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(100);
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    const { onScratchCountry } = renderJournal({ initialTripId: 'trip-2' });

    const scratchButtons = await screen.findAllByRole('button', {
      name: /Scratch Italy on the globe/i,
    });

    fireEvent.click(scratchButtons[0]);
    expect(onScratchCountry).toHaveBeenCalledTimes(1);
    expect(onScratchCountry).toHaveBeenCalledWith('IT');
  });

  it('suppresses gold CTA click after an aborted drag (dx=20)', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    const { onScratchCountry } = renderJournal({ initialTripId: 'trip-2' });

    const scratchButtons = await screen.findAllByRole('button', {
      name: /Scratch Italy on the globe/i,
    });
    const pagesEl = screen.getByTestId('journal-pages');

    // Drag 20px (> 10px drag-suppress threshold, < 40px page-turn threshold)
    fireEvent.pointerDown(scratchButtons[0], {
      pointerId: 21,
      pointerType: 'mouse',
      button: 0,
      clientX: 300,
      clientY: 260,
    });
    fireEvent.pointerUp(pagesEl, {
      pointerId: 21,
      pointerType: 'mouse',
      clientX: 320,
      clientY: 260,
    });

    // Page did not turn, and resulting click must be suppressed
    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Dolomites Escape, page 7 of 8'
    );
    fireEvent.click(scratchButtons[0]);
    expect(onScratchCountry).not.toHaveBeenCalled();
  });

  it('stays on Trip 1 instead of jumping to Trip 2 when shortening a note removes Trip 1 Notes page', async () => {
    const longNote = Array.from(
      { length: 20 },
      (_, idx) => `Paragraph ${idx + 1}: long mountain diary entry for trip one`
    ).join('\n');

    const response = makeJournalResponse({
      trips: [
        {
          tripId: 'trip-1',
          title: 'Alpine Spring',
          startDate: '2025-05-01',
          endDate: '2025-05-05',
          countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Vienna', countryCode: 'AT', latitude: 48.2, longitude: 16.37 }],
          note: longNote,
          imageAttachmentIds: [],
          images: [],
          canUploadPhotos: true,
        },
        {
          tripId: 'trip-2',
          title: 'Dolomites Escape',
          startDate: '2025-09-10',
          endDate: '2025-09-14',
          countries: [{ code: 'IT', state: 'Scratched', isFirstVisit: true }],
          stops: [{ title: 'Bolzano', countryCode: 'IT', latitude: 46.5, longitude: 11.35 }],
          note: 'Short Italian note',
          imageAttachmentIds: [],
          images: [],
          canUploadPhotos: true,
        },
      ],
    });

    vi.spyOn(api.atlas, 'journal').mockResolvedValue(response);
    vi.spyOn(api.atlas, 'saveJournalNote').mockResolvedValue(undefined);

    // Pages: Title(1), TOC(2), Trip1 Map(3), Story(4), Notes(5), Padding(6), Trip2 Map(7), Story(8)
    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    // Advance to Trip 1 Notes spread (pages 5-6)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Alpine Spring, page 5 of 8'
      );
    });

    // Open Edit note dialog and shorten the note so Trip 1's Notes spread disappears
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit note' })[0]);
    const dialogTextarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });
    fireEvent.change(dialogTextarea, { target: { value: 'Short note' } });

    await waitFor(() => {
      expect(screen.getByTestId('journal-position')).toHaveTextContent(
        'Alpine Spring, page 3 of 6'
      );
    });
    expect(screen.getByTestId('journal-position')).not.toHaveTextContent(
      'Dolomites Escape'
    );
  });

  it('renders an interactive Retry button on note save error that calls saveJournalNote again', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());
    const saveNoteSpy = vi
      .spyOn(api.atlas, 'saveJournalNote')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce(undefined);

    renderJournal({ initialTripId: 'trip-1' });

    const textarea = await screen.findByRole('textbox', {
      name: 'Journal notes for Alpine Spring',
    });

    fireEvent.change(textarea, { target: { value: 'Needs retry' } });
    fireEvent.blur(textarea);

    const retryButton = await screen.findByRole('button', { name: 'Try again' });
    expect(saveNoteSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(saveNoteSpy).toHaveBeenCalledTimes(2);
    });
    expect(saveNoteSpy).toHaveBeenLastCalledWith('trip-1', 'Needs retry');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('ignores defaultPrevented ArrowRight keydown events', async () => {
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalResponse());

    renderJournal({ initialTripId: 'trip-1' });
    await screen.findByText('Alpine Spring');

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    event.preventDefault();
    act(() => {
      window.dispatchEvent(event);
    });

    expect(screen.getByTestId('journal-position')).toHaveTextContent(
      'Alpine Spring, page 3 of 8'
    );
  });
});
