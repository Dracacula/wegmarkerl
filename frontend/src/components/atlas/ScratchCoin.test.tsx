import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import type { AtlasCountryDto } from '@/lib/types';
import {
  AtlasOverlays,
  type AtlasOverlaysProps,
  type OverlayStampPin,
  type OverlayUnderFoilPin,
} from './AtlasOverlays';
import { ScratchCoin, type CoinHitResult, type ScratchCoinProps } from './ScratchCoin';

// jsdom does not ship PointerEvent; polyfill from MouseEvent so pointer coordinates & pointerId propagate.
beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;

      constructor(type: string, params: PointerEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 0;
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

afterEach(() => {
  cleanup();
});

function renderCoin(overrides: Partial<ScratchCoinProps> = {}) {
  const props: ScratchCoinProps = {
    waitingCount: 2,
    locale: 'en',
    reducedMotion: false,
    onHitTest: vi.fn(() => null),
    onScratchPoint: vi.fn(),
    onScratchEnd: vi.fn(),
    onTapNextWaiting: vi.fn(),
    ...overrides,
  };
  const result = render(<ScratchCoin {...props} />);
  const button = screen.getByRole('button');
  return { ...result, button, props };
}

function makeCountry(
  code: string,
  state: AtlasCountryDto['state'],
  firstVisit: AtlasCountryDto['firstVisit'] = null
): AtlasCountryDto {
  return {
    code,
    state,
    firstVisit,
    availableOn: null,
    strokes: null,
  };
}

function renderOverlays(overrides: Partial<AtlasOverlaysProps> = {}) {
  const countriesByCode = new Map<string, AtlasCountryDto>([
    [
      'AT',
      makeCountry('AT', 'Scratched', {
        tripId: 'trip-at-1',
        tripTitle: 'Alpine Spring',
        startDate: '2026-05-01',
        endDate: '2026-05-04',
      }),
    ],
    [
      'DE',
      makeCountry('DE', 'Scratched', {
        tripId: 'trip-de-1',
        tripTitle: 'Bavaria Loop',
        startDate: '2024-10-04',
        endDate: '2024-10-06',
      }),
    ],
    ['IT', makeCountry('IT', 'UnderFoil')],
    ['NO', makeCountry('NO', 'UnderFoil')],
  ]);

  const props: AtlasOverlaysProps = {
    countriesByCode,
    underFoilPins: [],
    stampPins: [],
    activeScratchableCode: null,
    activeProgress: 0,
    justRevealedCode: null,
    usingFallbackStyle: false,
    locale: 'en',
    reducedMotion: false,
    onFlyToCountry: vi.fn(),
    onRevealCountry: vi.fn(),
    onOpenJournal: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    ...overrides,
  };

  const result = render(<AtlasOverlays {...props} />);
  return { ...result, props };
}

describe('ScratchCoin', () => {
  it('triggers onTapNextWaiting once on tap without exceeding drag threshold', () => {
    const { button, props } = renderCoin({ waitingCount: 2 });

    fireEvent.pointerDown(button, { pointerId: 1, button: 0, clientX: 40, clientY: 500 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 43, clientY: 502 });
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 43, clientY: 502 });
    // Trailing browser click after pointerup must not double-trigger.
    fireEvent.click(button);

    expect(props.onTapNextWaiting).toHaveBeenCalledTimes(1);
    expect(props.onHitTest).not.toHaveBeenCalled();
    expect(props.onScratchPoint).not.toHaveBeenCalled();
  });

  it('triggers onTapNextWaiting on keyboard Enter and Space', () => {
    const { button, props } = renderCoin({ waitingCount: 3 });

    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.keyDown(button, { key: ' ' });

    expect(props.onTapNextWaiting).toHaveBeenCalledTimes(2);
  });

  it('hides waiting badge and stays safe when waitingCount is 0', () => {
    const { button, props, container } = renderCoin({ waitingCount: 0 });

    expect(button.getAttribute('aria-label')).toContain('no countries waiting');
    expect(button.className).toContain('opacity-65');
    expect(container.querySelector('.font-numeric')).toBeNull();

    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(props.onTapNextWaiting).not.toHaveBeenCalled();
  });

  it('drags over a scratchable UnderFoil country, emits stroke points, and flushes on release', () => {
    const hitIT: CoinHitResult = {
      lng: 12.5,
      lat: 42.5,
      underFoilCode: 'IT',
      canScratch: true,
      radiusDeg: 0.45,
    };
    const hitIT2: CoinHitResult = {
      lng: 12.8,
      lat: 42.7,
      underFoilCode: 'IT',
      canScratch: true,
      radiusDeg: 0.45,
    };
    const onHitTest = vi
      .fn<ScratchCoinProps['onHitTest']>()
      .mockReturnValueOnce(hitIT)
      .mockReturnValueOnce(hitIT2);

    const { button, props } = renderCoin({ onHitTest });

    fireEvent.pointerDown(button, { pointerId: 7, button: 0, clientX: 50, clientY: 500 });
    fireEvent.pointerMove(button, { pointerId: 7, clientX: 200, clientY: 320 });
    fireEvent.pointerMove(button, { pointerId: 7, clientX: 215, clientY: 310 });
    expect(button.style.transform).toContain('translate3d(165px, -190px, 0)');

    fireEvent.pointerUp(button, { pointerId: 7, clientX: 215, clientY: 310 });
    fireEvent.click(button);

    expect(props.onTapNextWaiting).not.toHaveBeenCalled();
    expect(props.onScratchPoint).toHaveBeenCalledTimes(2);
    expect(props.onScratchPoint).toHaveBeenNthCalledWith(1, 'IT', 12.5, 42.5, 0.45, true);
    expect(props.onScratchPoint).toHaveBeenNthCalledWith(2, 'IT', 12.8, 42.7, 0.45, false);
    expect(props.onScratchEnd).toHaveBeenCalledTimes(1);
    expect(props.onScratchEnd).toHaveBeenCalledWith('IT');
    expect(button.style.transform).toBe('translate3d(0px, 0px, 0)');
    expect(button.style.transition).toContain('220ms');
  });

  it('ends previous stroke and starts a new stroke when dragging across two countries', () => {
    const onHitTest = vi
      .fn<ScratchCoinProps['onHitTest']>()
      .mockReturnValueOnce({
        lng: 12.5,
        lat: 42.5,
        underFoilCode: 'IT',
        canScratch: true,
        radiusDeg: 0.4,
      })
      .mockReturnValueOnce({
        lng: 10.5,
        lat: 61.2,
        underFoilCode: 'NO',
        canScratch: true,
        radiusDeg: 0.6,
      });

    const { button, props } = renderCoin({ onHitTest, reducedMotion: true });

    fireEvent.pointerDown(button, { pointerId: 2, button: 0, clientX: 50, clientY: 500 });
    fireEvent.pointerMove(button, { pointerId: 2, clientX: 180, clientY: 340 });
    fireEvent.pointerMove(button, { pointerId: 2, clientX: 200, clientY: 220 });
    fireEvent.pointerUp(button, { pointerId: 2, clientX: 200, clientY: 220 });

    expect(props.onScratchEnd).toHaveBeenNthCalledWith(1, 'IT');
    expect(props.onScratchPoint).toHaveBeenNthCalledWith(2, 'NO', 10.5, 61.2, 0.6, true);
    expect(props.onScratchEnd).toHaveBeenNthCalledWith(2, 'NO');
    expect(button.style.transition).toBe('none');
  });

  it('shows zoom-in hint and leaves no mark when dragging over UnderFoil below usable zoom', () => {
    const onHitTest = vi.fn<ScratchCoinProps['onHitTest']>(() => ({
      lng: 12.5,
      lat: 42.5,
      underFoilCode: 'IT',
      canScratch: false,
      radiusDeg: 1.8,
    }));

    const { button, props } = renderCoin({ onHitTest });

    fireEvent.pointerDown(button, { pointerId: 3, button: 0, clientX: 40, clientY: 500 });
    fireEvent.pointerMove(button, { pointerId: 3, clientX: 220, clientY: 260 });

    expect(screen.getByText('Zoom in to scratch Italy')).toBeInTheDocument();
    expect(props.onScratchPoint).not.toHaveBeenCalled();

    fireEvent.pointerUp(button, { pointerId: 3, clientX: 220, clientY: 260 });
    expect(screen.queryByText('Zoom in to scratch Italy')).not.toBeInTheDocument();
    expect(props.onScratchEnd).not.toHaveBeenCalled();
  });

  it('clamps the zoom-in hint pill inside viewport bounds when dragging near the top-left edge', () => {
    const origInnerWidth = window.innerWidth;
    const origInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });

    try {
      const onHitTest = vi.fn<ScratchCoinProps['onHitTest']>(() => ({
        lng: 12.5,
        lat: 42.5,
        underFoilCode: 'IT',
        canScratch: false,
        radiusDeg: 1.8,
      }));

      const { button } = renderCoin({ onHitTest });

      fireEvent.pointerDown(button, { pointerId: 9, button: 0, clientX: 40, clientY: 640 });
      fireEvent.pointerMove(button, { pointerId: 9, clientX: 4, clientY: 8 });

      const hintWrapper = screen.getByTestId('atlas-zoom-hint');
      const match = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0\)/.exec(
        hintWrapper.style.transform
      );
      expect(match).not.toBeNull();
      const x = Number(match![1]);
      const y = Number(match![2]);
      expect(x).toBeGreaterThanOrEqual(12);
      expect(y).toBeGreaterThanOrEqual(12);
      expect(x).toBeLessThanOrEqual(390 - 12);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerHeight });
    }
  });
});

describe('AtlasOverlays', () => {
  it('omits the top-left countries summary chip', () => {
    renderOverlays();

    expect(screen.queryByText(/countr(y|ies) on your map/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/waiting under foil/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Journal' })).not.toBeInTheDocument();
  });

  it('renders pulsing circles only for non-scratchable UnderFoil pins and calls onFlyToCountry', () => {
    const underFoilPins: OverlayUnderFoilPin[] = [
      { code: 'NO', x: 320, y: 140, canScratch: false, screenWidth: 38 },
      { code: 'IT', x: 340, y: 260, canScratch: true, screenWidth: 160 },
    ];

    const { props } = renderOverlays({ underFoilPins });

    const norwayBtn = screen.getByRole('button', { name: 'Fly to Norway' });
    expect(norwayBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fly to Italy' })).not.toBeInTheDocument();

    fireEvent.click(norwayBtn);
    expect(props.onFlyToCountry).toHaveBeenCalledTimes(1);
    expect(props.onFlyToCountry).toHaveBeenCalledWith('NO');
  });

  it('renders scratch bar with progress percentage and calls onRevealCountry on Reveal for me', () => {
    const { props } = renderOverlays({
      activeScratchableCode: 'IT',
      activeProgress: 0.42,
    });

    const pill = screen.getByTestId('atlas-scratch-progress-pill');
    expect(pill).toBeInTheDocument();
    expect(pill).toHaveClass('overflow-hidden');
    expect(pill.parentElement).toHaveClass('bottom-[92px]', 'sm:bottom-[108px]', 'md:bottom-4');

    const countryLabel = screen.getByText('Italy');
    expect(countryLabel).toBeInTheDocument();
    expect(countryLabel).toHaveClass('min-w-0', 'shrink', 'truncate');
    expect(countryLabel).not.toHaveClass('shrink-0');

    expect(screen.getByText('42%')).toBeInTheDocument();
    const progressBar = screen.getByRole('progressbar', { name: 'Italy' });
    expect(progressBar).toHaveAttribute('aria-valuenow', '42');

    fireEvent.click(screen.getByRole('button', { name: 'Reveal for me' }));
    expect(props.onRevealCountry).toHaveBeenCalledTimes(1);
    expect(props.onRevealCountry).toHaveBeenCalledWith('IT');
  });

  it('renders passport stamps only above 76px width threshold, uses theme tokens, and opens journal with tripId', () => {
    const stampPins: OverlayStampPin[] = [
      { code: 'AT', x: 410, y: 230, screenWidth: 120 },
      { code: 'DE', x: 370, y: 160, screenWidth: 75 }, // below 76px threshold -> hidden
    ];

    const { props, container } = renderOverlays({
      stampPins,
      justRevealedCode: 'AT',
    });

    const austriaStamp = screen.getByRole('button', { name: 'Open Austria in journal' });
    expect(austriaStamp).toBeInTheDocument();
    expect(austriaStamp.innerHTML).toContain('bg-[var(--atlas-stamp-bg)]');
    expect(austriaStamp.innerHTML).toContain('border-[var(--atlas-stamp-border)]');
    expect(container.innerHTML).not.toContain('dark:');
    expect(screen.getByText('First visit')).toBeInTheDocument();
    expect(screen.getByText('1 - 4 May 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Germany in journal' })).not.toBeInTheDocument();

    // Polite live region announces revealed country
    expect(screen.getByRole('status')).toHaveTextContent('Austria revealed');

    fireEvent.click(austriaStamp);
    expect(props.onOpenJournal).toHaveBeenCalledTimes(1);
    expect(props.onOpenJournal).toHaveBeenCalledWith('trip-at-1');
  });

  it('wires zoom controls, 3-state legend, and fallback outline badge', () => {
    const { props } = renderOverlays({ usingFallbackStyle: true });

    expect(screen.getByText('Scratched')).toBeInTheDocument();
    expect(screen.getByText('Under foil')).toBeInTheDocument();
    expect(screen.getByText('Trip planned')).toBeInTheDocument();
    expect(screen.getByText('Outline globe')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));

    expect(props.onZoomIn).toHaveBeenCalledTimes(1);
    expect(props.onZoomOut).toHaveBeenCalledTimes(1);
  });
});
