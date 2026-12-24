import type { CSSProperties } from 'react';
import { CURL } from '../config/motion';
import { PAGE_CHROME } from '../config/pageChrome';
import { BOOK_LAYERS, BOOK_SCALE_VAR } from '../config/shell';

interface TurnCurlProps {
  side: 'prev' | 'next';
  label: string;
  onClick(): void;
  covered?: boolean;
}

const CORNER = {
  prev: { edge: 'left', angle: '45deg', inner: 'borderTopRightRadius', outer: 'borderBottomLeftRadius', shadowX: '2px' },
  next: { edge: 'right', angle: '315deg', inner: 'borderTopLeftRadius', outer: 'borderBottomRightRadius', shadowX: '-2px' },
} as const;

const TONES =
  '[--curl-under:var(--book-paper-edge)] [--curl-fold:var(--book-paper-warm)] [[data-theme=dark]_&]:[--curl-under:var(--book-pencil)] [[data-theme=dark]_&]:[--curl-fold:var(--book-paper-edge)]';
const SIZES = '[--curl:var(--curl-rest)] hover:[--curl:var(--curl-hover)] focus-visible:[--curl:var(--curl-hover)] active:[--curl:var(--curl-hover)]';

export function TurnCurl({ side, label, onClick, covered = false }: TurnCurlProps) {
  const { edge, angle, inner, outer, shadowX } = CORNER[side];
  const size = `min(var(--curl), calc(${PAGE_CHROME.folioInset}px * var(${BOOK_SCALE_VAR}, 1) - ${CURL.folioGapPx}px))`;
  const grow: CSSProperties = { width: size, height: size, transitionDuration: `${CURL.growMs}ms` };
  return (
    <button
      type="button"
      data-testid={`book-turn-${side}`}
      data-turn-through="true"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`group absolute bottom-0 m-0 cursor-grab touch-none appearance-none border-0 bg-transparent p-0 outline-none [-webkit-tap-highlight-color:transparent] active:cursor-grabbing ${SIZES} ${TONES}`}
      style={
        {
          [edge]: 0,
          width: CURL.targetPx,
          height: CURL.targetPx,
          zIndex: BOOK_LAYERS.curl,
          pointerEvents: covered ? 'none' : undefined,
          transformOrigin: `${edge} bottom`,
          transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
          '--curl-rest': `${CURL.restPx}px`,
          '--curl-hover': `${CURL.hoverPx}px`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="absolute bottom-0 transition-[width,height] ease-out motion-reduce:transition-none"
        style={{
          ...grow,
          [edge]: 0,
          [inner]: CURL.radiusPx,
          [outer]: CURL.radiusPx,
          background: `linear-gradient(${angle}, var(--curl-under) 0 50%, var(--curl-fold) 50% 62%, var(--book-paper) 100%)`,
          boxShadow: `${shadowX} ${CURL.shadow}`,
        }}
      />
      <span
        aria-hidden="true"
        className="absolute outline-offset-2 group-focus-visible:outline-2 group-focus-visible:outline-solid group-focus-visible:outline-[var(--book-focus)]"
        style={{ ...grow, [edge]: CURL.ringInsetPx, bottom: CURL.ringInsetPx, borderRadius: CURL.ringRadiusPx }}
      />
    </button>
  );
}
