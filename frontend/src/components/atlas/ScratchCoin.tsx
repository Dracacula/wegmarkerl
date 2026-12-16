import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { getCountryName } from './atlasMath';

export interface CoinHitResult {
  lng: number;
  lat: number;
  underFoilCode: string | null;
  canScratch: boolean;
  radiusDeg: number;
}

export interface ScratchCoinProps {
  waitingCount: number;
  locale: string;
  reducedMotion: boolean;
  disabled?: boolean;
  onHitTest: (clientX: number, clientY: number, coinRadiusPx: number) => CoinHitResult | null;
  onScratchPoint: (
    code: string,
    lng: number,
    lat: number,
    radiusDeg: number,
    isStart: boolean
  ) => void;
  onScratchEnd: (code: string) => void;
  onTapNextWaiting: () => void;
}

const DRAG_THRESHOLD_PX = 6;
const MIN_SCRATCH_STEP_PX = 3;
const DEFAULT_COIN_RADIUS_PX = 28;
const HINT_EDGE_PADDING_PX = 12;
const HINT_COIN_GAP_PX = 12;
const FALLBACK_HINT_WIDTH_PX = 220;
const FALLBACK_HINT_HEIGHT_PX = 32;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  isDragging: boolean;
  activeCode: string | null;
  lastEmittedX: number | null;
  lastEmittedY: number | null;
  coinRadiusPx: number;
}

function MintedGoldCoinSvg({ idPrefix }: { idPrefix: string }) {
  const rimGradId = `${idPrefix}-rim`;
  const faceGradId = `${idPrefix}-face`;
  const sheenGradId = `${idPrefix}-sheen`;
  const arcPathId = `${idPrefix}-arc`;

  return (
    <svg
      viewBox="0 0 64 64"
      className="h-full w-full block overflow-visible drop-shadow-[0_2px_4px_rgb(21_34_43/0.28)]"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={rimGradId} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="#FDF2C0" />
          <stop offset="32%" stopColor="#E6BA52" />
          <stop offset="72%" stopColor="#B8831E" />
          <stop offset="100%" stopColor="#8C5C0E" />
        </linearGradient>

        <radialGradient id={faceGradId} cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FBE9A4" />
          <stop offset="38%" stopColor="#E7BD56" />
          <stop offset="78%" stopColor="#C9962B" />
          <stop offset="100%" stopColor="#9E6C14" />
        </radialGradient>

        <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF7D6" stopOpacity="0.48" />
          <stop offset="38%" stopColor="#FFF7D6" stopOpacity="0.06" />
          <stop offset="62%" stopColor="#7A4E0B" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#FFF7D6" stopOpacity="0.22" />
        </linearGradient>

        <path id={arcPathId} d="M 11.5,32 A 20.5,20.5 0 1,1 52.5,32" />
      </defs>

      {/* Outer minted bevel */}
      <circle cx="32" cy="32" r="30.5" fill={`url(#${rimGradId})`} />

      {/* Main brushed coin face */}
      <circle cx="32" cy="32" r="27.2" fill={`url(#${faceGradId})`} />

      {/* Subtle diagonal metallic sheen */}
      <circle cx="32" cy="32" r="27.2" fill={`url(#${sheenGradId})`} />

      {/* Milled outer edge notches */}
      <circle
        cx="32"
        cy="32"
        r="28.9"
        fill="none"
        stroke="#7F530C"
        strokeOpacity="0.45"
        strokeWidth="1.2"
        strokeDasharray="1.5 1.85"
      />

      {/* Recessed inner rim ring */}
      <circle
        cx="32"
        cy="32"
        r="24.2"
        fill="none"
        stroke="#8C5C0E"
        strokeOpacity="0.48"
        strokeWidth="0.9"
      />
      <circle
        cx="32"
        cy="32"
        r="23.3"
        fill="none"
        stroke="#FDF1BD"
        strokeOpacity="0.45"
        strokeWidth="0.65"
      />

      {/* Curved WEGMARKERL rim inscription */}
      <text
        fill="#784C09"
        fillOpacity="0.88"
        fontSize="5.2"
        fontWeight="700"
        letterSpacing="1.15"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        <textPath href={`#${arcPathId}`} startOffset="50%" textAnchor="middle">
          WEGMARKERL
        </textPath>
      </text>

      {/* Alpine mountain peaks emblem with subtle stamped relief */}
      <g transform="translate(0, 1.5)">
        {/* Relief highlight offset */}
        <path
          d="M 19.5 41 L 28.2 26.2 L 33.4 34.4 L 37.6 28.4 L 44.5 41 Z"
          fill="none"
          stroke="#FCEAA8"
          strokeOpacity="0.55"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="translate(0.5, 0.7)"
        />
        {/* Primary engraved peaks */}
        <path
          d="M 19.5 41 L 28.2 26.2 L 33.4 34.4 L 37.6 28.4 L 44.5 41 Z"
          fill="none"
          stroke="#7A4D09"
          strokeWidth="2.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Snow ridge detail */}
        <path
          d="M 25.1 31.6 L 28.2 29.8 L 30.8 31.9"
          fill="none"
          stroke="#7A4D09"
          strokeOpacity="0.72"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Baseline trail mark */}
        <line
          x1="23.5"
          y1="44.8"
          x2="40.5"
          y2="44.8"
          stroke="#7A4D09"
          strokeOpacity="0.58"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function ScratchCoin({
  waitingCount,
  locale,
  reducedMotion,
  disabled = false,
  onHitTest,
  onScratchPoint,
  onScratchEnd,
  onTapNextWaiting,
}: ScratchCoinProps) {
  const { t } = useTranslation();
  const rawId = useId();
  const svgIdPrefix = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const holderRef = useRef<HTMLDivElement | null>(null);
  const coinBtnRef = useRef<HTMLButtonElement | null>(null);
  const hintAnchorRef = useRef<HTMLDivElement | null>(null);
  const lastPointerRef = useRef<{ clientX: number; clientY: number; coinRadiusPx: number } | null>(
    null
  );
  const dragRef = useRef<DragSession | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const onScratchEndRef = useRef(onScratchEnd);
  onScratchEndRef.current = onScratchEnd;

  const [isDragging, setIsDragging] = useState(false);
  const [zoomHintCode, setZoomHintCode] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
      if (dragRef.current?.activeCode) {
        onScratchEndRef.current(dragRef.current.activeCode);
      }
      dragRef.current = null;
    };
  }, []);

  const positionZoomHint = useCallback((clientX: number, clientY: number, coinRadiusPx: number) => {
    const hintEl = hintAnchorRef.current;
    if (!hintEl) return;

    const offsetParent = holderRef.current?.offsetParent as HTMLElement | null;
    const rawRect = offsetParent?.getBoundingClientRect();
    const hasContainerRect = Boolean(rawRect && rawRect.width > 0 && rawRect.height > 0);
    const containerLeft = hasContainerRect && rawRect ? rawRect.left : 0;
    const containerTop = hasContainerRect && rawRect ? rawRect.top : 0;
    const containerWidth =
      hasContainerRect && rawRect
        ? rawRect.width
        : typeof window !== 'undefined' && window.innerWidth > 0
          ? window.innerWidth
          : 390;
    const containerHeight =
      hasContainerRect && rawRect
        ? rawRect.height
        : typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerHeight
          : 700;

    const relX = clientX - containerLeft;
    const relY = clientY - containerTop;

    const maxAllowedWidth = Math.max(0, containerWidth - HINT_EDGE_PADDING_PX * 2);
    const pillWidth = Math.min(
      hintEl.offsetWidth > 0 ? hintEl.offsetWidth : FALLBACK_HINT_WIDTH_PX,
      maxAllowedWidth
    );
    const pillHeight = hintEl.offsetHeight > 0 ? hintEl.offsetHeight : FALLBACK_HINT_HEIGHT_PX;

    const maxLeft = Math.max(
      HINT_EDGE_PADDING_PX,
      containerWidth - HINT_EDGE_PADDING_PX - pillWidth
    );
    const clampedLeft = clamp(relX - pillWidth / 2, HINT_EDGE_PADDING_PX, maxLeft);

    let desiredTop = relY - coinRadiusPx - HINT_COIN_GAP_PX - pillHeight;
    if (desiredTop < HINT_EDGE_PADDING_PX) {
      desiredTop = relY + coinRadiusPx + HINT_COIN_GAP_PX;
    }
    const maxTop = Math.max(
      HINT_EDGE_PADDING_PX,
      containerHeight - HINT_EDGE_PADDING_PX - pillHeight
    );
    const clampedTop = clamp(desiredTop, HINT_EDGE_PADDING_PX, maxTop);

    hintEl.style.transform = `translate3d(${Math.round(clampedLeft)}px, ${Math.round(clampedTop)}px, 0)`;
  }, []);

  useLayoutEffect(() => {
    if (!zoomHintCode) return;
    const last = lastPointerRef.current;
    if (last) {
      positionZoomHint(last.clientX, last.clientY, last.coinRadiusPx);
    }
  }, [zoomHintCode, positionZoomHint]);

  const applyTransforms = (
    dx: number,
    dy: number,
    dragging: boolean,
    clientX?: number,
    clientY?: number,
    coinRadiusPx?: number
  ) => {
    const coinEl = coinBtnRef.current;
    if (coinEl) {
      coinEl.style.transition =
        dragging || reducedMotion ? 'none' : 'transform 220ms var(--ease-out)';
      coinEl.style.transform = dragging
        ? `translate3d(${dx}px, ${dy}px, 0) scale(1.06)`
        : 'translate3d(0px, 0px, 0)';
    }
    if (dragging && clientX !== undefined && clientY !== undefined) {
      positionZoomHint(clientX, clientY, coinRadiusPx ?? DEFAULT_COIN_RADIUS_PX);
    }
  };

  const scheduleSuppressReset = () => {
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Synthetic pointer events in test environments may not carry an active pointer id.
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const coinRadiusPx = rect.width > 0 ? rect.width / 2 : DEFAULT_COIN_RADIUS_PX;
    const startX = Number.isFinite(e.clientX) ? e.clientX : 0;
    const startY = Number.isFinite(e.clientY) ? e.clientY : 0;

    dragRef.current = {
      pointerId: e.pointerId,
      startX,
      startY,
      isDragging: false,
      activeCode: null,
      lastEmittedX: null,
      lastEmittedY: null,
      coinRadiusPx,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const clientX = Number.isFinite(e.clientX) ? e.clientX : session.startX;
    const clientY = Number.isFinite(e.clientY) ? e.clientY : session.startY;
    const dx = clientX - session.startX;
    const dy = clientY - session.startY;

    if (!session.isDragging) {
      if (!(Math.hypot(dx, dy) > DRAG_THRESHOLD_PX)) {
        return;
      }
      session.isDragging = true;
      setIsDragging(true);
    }

    lastPointerRef.current = { clientX, clientY, coinRadiusPx: session.coinRadiusPx };

    // Perform hit-test (reads layout) before mutating coin transform to avoid layout thrashing.
    const hit = onHitTest(clientX, clientY, session.coinRadiusPx);
    applyTransforms(dx, dy, true, clientX, clientY, session.coinRadiusPx);

    if (hit?.underFoilCode && hit.canScratch) {
      setZoomHintCode((prev) => (prev === null ? null : null));
      let isStart = false;
      if (session.activeCode && session.activeCode !== hit.underFoilCode) {
        onScratchEnd(session.activeCode);
        isStart = true;
      } else if (session.activeCode === null) {
        isStart = true;
      }
      if (
        !isStart &&
        session.lastEmittedX !== null &&
        session.lastEmittedY !== null &&
        Math.hypot(clientX - session.lastEmittedX, clientY - session.lastEmittedY) <
          MIN_SCRATCH_STEP_PX
      ) {
        return;
      }
      session.activeCode = hit.underFoilCode;
      session.lastEmittedX = clientX;
      session.lastEmittedY = clientY;
      onScratchPoint(hit.underFoilCode, hit.lng, hit.lat, hit.radiusDeg, isStart);
    } else if (hit?.underFoilCode && !hit.canScratch) {
      if (session.activeCode) {
        onScratchEnd(session.activeCode);
        session.activeCode = null;
      }
      const blockedCode = hit.underFoilCode;
      setZoomHintCode((prev) => (prev === blockedCode ? prev : blockedCode));
    } else {
      setZoomHintCode((prev) => (prev === null ? null : null));
      if (session.activeCode) {
        onScratchEnd(session.activeCode);
        session.activeCode = null;
      }
    }
  };

  const finishPointerSession = (
    e: React.PointerEvent<HTMLButtonElement>,
    cancelled: boolean
  ) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors on synthetic events.
    }

    const { isDragging: wasDragging, activeCode } = session;
    dragRef.current = null;

    if (wasDragging) {
      scheduleSuppressReset();
      if (activeCode) {
        onScratchEnd(activeCode);
      }
      lastPointerRef.current = null;
      setZoomHintCode(null);
      setIsDragging(false);
      applyTransforms(0, 0, false);
      return;
    }

    if (!cancelled) {
      scheduleSuppressReset();
      if (!disabled && waitingCount > 0) {
        onTapNextWaiting();
      }
    }
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
      return;
    }
    if (!disabled && waitingCount > 0) {
      onTapNextWaiting();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat && waitingCount > 0) {
        onTapNextWaiting();
      }
    }
  };

  const isMuted = waitingCount === 0;
  const ariaLabel =
    waitingCount > 0
      ? t('atlas.coinAriaLabel', {
          count: waitingCount,
          defaultValue:
            'Scratch coin, {{count}} waiting. Press to fly to next country or drag over gold foil.',
        })
      : t('atlas.coinEmptyAriaLabel', {
          defaultValue: 'Scratch coin, no countries waiting under foil',
        });

  const zoomHintCountry = zoomHintCode ? getCountryName(zoomHintCode, locale) : '';
  const zoomHintText = zoomHintCode
    ? t('atlas.zoomInToScratch', {
        country: zoomHintCountry,
        defaultValue: 'Zoom in to scratch {{country}}',
      })
    : '';

  const coinTransition =
    isDragging || reducedMotion ? 'none' : 'transform 220ms var(--ease-out)';

  return (
    <>
      {/* Viewport-clamped floating zoom-in hint so dragging near edges never clips */}
      {zoomHintCode && (
        <div
          ref={hintAnchorRef}
          data-testid="atlas-zoom-hint"
          className="pointer-events-none absolute top-0 left-0 z-30 max-w-[calc(100%-24px)]"
          style={{ willChange: isDragging ? 'transform' : undefined }}
        >
          <div
            role="status"
            aria-live="polite"
            className="truncate rounded-[var(--radius-pill)] bg-[var(--ink-primary)] text-[var(--ink-inverse)] px-3 py-1.5 text-xs font-medium shadow-[var(--elevation-popover)]"
          >
            {zoomHintText}
          </div>
        </div>
      )}

      <div
        ref={holderRef}
        className={cn(
          'absolute bottom-3 start-3 sm:bottom-5 sm:start-5 select-none',
          isDragging ? 'z-30' : 'z-20'
        )}
      >
        {/* Recessed circular holder dish */}
        <div
          className={cn(
            'relative h-16 w-16 sm:h-[76px] sm:w-[76px] rounded-full flex items-center justify-center',
            'bg-[var(--surface-elevated)]/92 backdrop-blur-sm',
            'border border-[var(--border-strong)]',
            'shadow-[var(--atlas-coin-dish-shadow)]'
          )}
        >
          {/* Subtle inner dish groove */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[5px] rounded-full border border-[var(--border-subtle)]"
          />

          {/* Minted gold scratch coin button */}
          <button
            ref={coinBtnRef}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel}
            title={ariaLabel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishPointerSession(e, false)}
            onPointerCancel={(e) => finishPointerSession(e, true)}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            style={{
              transition: coinTransition,
              willChange: isDragging ? 'transform' : undefined,
            }}
            className={cn(
              'relative h-[52px] w-[52px] sm:h-[60px] sm:w-[60px] rounded-full p-0 border-0 bg-transparent',
              'touch-none select-none',
              disabled
                ? 'opacity-45 cursor-not-allowed'
                : isMuted
                  ? 'opacity-65 cursor-pointer'
                  : 'cursor-grab active:cursor-grabbing',
              isDragging && 'drop-shadow-[0_12px_20px_rgb(21_34_43/0.34)]'
            )}
          >
            <MintedGoldCoinSvg idPrefix={svgIdPrefix} />
          </button>

          {/* Remaining waiting-countries badge */}
          {waitingCount > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute -top-1 -end-1 min-w-[22px] h-[22px] px-1.5 rounded-full',
                'bg-[var(--ink-primary)] text-[var(--ink-inverse)]',
                'border-2 border-[var(--surface)]',
                'font-numeric tabular-nums text-xs font-bold leading-none',
                'inline-flex items-center justify-center shadow-sm'
              )}
            >
              {waitingCount}
            </span>
          )}
        </div>
      </div>
    </>
  );
}
