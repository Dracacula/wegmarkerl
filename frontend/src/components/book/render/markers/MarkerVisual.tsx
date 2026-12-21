import type { ReactNode } from 'react';
import type { CSSProperties } from 'react';
import { MARKER_STYLE, RIBBON_SHAPE } from '../../config/markers';
import { CHAPTER_COLOUR_TOKENS, CHAPTER_INK_TOKENS } from '../../config/contentsDesigns';
import type { JournalMarker } from '../../domain/bookMarkers';
import { TAB_COLOURS } from '../../domain/catalog';
import type { MarkerEdge } from '../../domain/markerGeometry';

const colourOf = (id: string | undefined): string => CHAPTER_COLOUR_TOKENS[id ?? ''] ?? CHAPTER_COLOUR_TOKENS[TAB_COLOURS[0]];
const inkOf = (id: string | undefined): string => CHAPTER_INK_TOKENS[id ?? ''] ?? CHAPTER_INK_TOKENS[TAB_COLOURS[0]];

export function RibbonVisual({ marker }: { marker: JournalMarker }) {
  const shape = RIBBON_SHAPE[marker.edge as MarkerEdge] ?? RIBBON_SHAPE.top;
  const brass = (marker.colour ?? 'brass') === 'brass';
  return (
    <span
      aria-hidden="true"
      className="absolute inset-0"
      style={{
        clipPath: shape.clip,
        background: brass ? undefined : colourOf(marker.colour),
        backgroundImage: brass ? `var(--book-ribbon)` : undefined,
        filter: `drop-shadow(${MARKER_STYLE.ribbonShadow})`,
      }}
    />
  );
}

export function TabVisual({ marker }: { marker: JournalMarker }) {
  const edge = (marker.edge as MarkerEdge) ?? 'right';
  const vertical = edge === 'left' || edge === 'right';
  const style: CSSProperties = {
    background: colourOf(marker.colour),
    color: inkOf(marker.colour),
    borderRadius: MARKER_STYLE.tabRadius[edge],
    boxShadow: MARKER_STYLE.tabShadow,
    font: MARKER_STYLE.tabFont,
    padding: MARKER_STYLE.tabPadding,
    writingMode: vertical ? 'vertical-rl' : undefined,
    textAlign: 'center',
  };
  return (
    <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center overflow-hidden" style={style}>
      <span
        className="min-h-0 min-w-0 overflow-hidden"
        style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: MARKER_STYLE.tabLines, lineHeight: 1.15, overflowWrap: 'anywhere' }}
      >
        {marker.text}
      </span>
    </span>
  );
}

export function StickyVisual({ marker, placeholder, children }: { marker: JournalMarker; placeholder?: string; children?: ReactNode }) {
  return (
    <span
      aria-hidden={children ? undefined : 'true'}
      data-empty={!marker.text && placeholder ? 'true' : undefined}
      className="absolute inset-0 overflow-hidden whitespace-pre-wrap break-words"
      style={{
        background: `var(--book-sticky-${marker.tint ?? 'butter'})`,
        color: 'var(--book-sticky-ink)',
        font: MARKER_STYLE.stickyFont,
        padding: MARKER_STYLE.stickyPadding,
        boxShadow: MARKER_STYLE.stickyShadow,
      }}
    >
      {children ?? (marker.text || (placeholder && <span style={{ opacity: MARKER_STYLE.placeholderOpacity }}>{placeholder}</span>))}
    </span>
  );
}
