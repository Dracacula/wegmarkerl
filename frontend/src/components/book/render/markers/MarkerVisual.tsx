import type { ReactNode } from 'react';
import type { CSSProperties } from 'react';
import { MARKER_SIZES, MARKER_STYLE } from '../../config/markers';
import { RIBBON, RIBBON_STYLE } from '../../config/shell';
import { CHAPTER_COLOUR_TOKENS, CHAPTER_INK_TOKENS } from '../../config/contentsDesigns';
import type { JournalMarker } from '../../domain/bookMarkers';
import { MARKER_CATALOG, TAB_COLOURS } from '../../domain/catalog';
import type { MarkerEdge } from '../../domain/markerGeometry';
import type { ShownMarker } from '../../domain/markerLooks';
import { StickyHint, StickyPaper, StickyText } from '../StickyPaper';
import { lineClamp } from '../lineClamp';

const colourOf = (id: string | undefined): string => CHAPTER_COLOUR_TOKENS[id ?? ''] ?? CHAPTER_COLOUR_TOKENS[TAB_COLOURS[0]];
const inkOf = (id: string | undefined): string => CHAPTER_INK_TOKENS[id ?? ''] ?? CHAPTER_INK_TOKENS[TAB_COLOURS[0]];

function ribbonPaint({ today, colour }: ShownMarker): string {
  if (colour && colour !== 'brass') return colourOf(colour);
  return today ? 'var(--book-ribbon)' : 'var(--book-ribbon-brass)';
}

/** The shadow sits on a wrapper: the clip would cut it off. */
export function RibbonVisual({ marker }: { marker: ShownMarker }) {
  const { shadow, clip, stitch } = RIBBON_STYLE;
  const line = (place: CSSProperties) => <span className="absolute inset-x-0" style={{ ...place, height: stitch.h, background: stitch.colour }} />;
  return (
    <span aria-hidden="true" data-ribbon-colour={marker.colour} className="absolute inset-0" style={{ filter: shadow, ...(marker.today && { insetInline: (MARKER_SIZES.ribbon.along - RIBBON.w) / 2 }) }}>
      <span className="absolute inset-0" style={{ background: ribbonPaint(marker), clipPath: marker.today ? clip.today : clip.page }}>
        {marker.today && (
          <>
            {line({ top: stitch.head })}
            {line({ bottom: stitch.tail[0] })}
            {line({ bottom: stitch.tail[1] })}
          </>
        )}
      </span>
    </span>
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
        style={{ ...lineClamp(MARKER_STYLE.tabLines), lineHeight: 1.15, overflowWrap: 'anywhere' }}
      >
        {marker.text}
      </span>
    </span>
  );
}

export const STICKY_MARKER_TYPE = { fontFamily: 'var(--font-hand)' } as const;

export const stickyMarkerLook = ({ design, tint }: JournalMarker) => ({
  design,
  paper: `var(--book-sticky-${tint ?? MARKER_CATALOG.stickyTints[0]})`,
  ink: 'var(--book-sticky-ink)',
});

interface StickyVisualProps {
  marker: JournalMarker;
  hints?: { title: string; body: string };
  title?: ReactNode;
  body?: ReactNode;
  onCut?(cut: boolean): void;
}

export function StickyVisual({ marker, hints, title, body, onCut }: StickyVisualProps) {
  const editing = title !== undefined || body !== undefined;
  const hint = (text: string | undefined) => text && <StickyHint>{text}</StickyHint>;
  return (
    <div aria-hidden={editing ? undefined : 'true'} data-empty={!marker.text && hints ? 'true' : undefined} className="absolute inset-0">
      <StickyPaper
        {...stickyMarkerLook(marker)}
        type={{ font: MARKER_STYLE.stickyFont }}
        title={marker.header ? (title ?? (marker.title || hint(hints?.title) || '')) : undefined}
      >
        {body ?? <StickyText onCut={onCut}>{marker.text || hint(hints?.body)}</StickyText>}
      </StickyPaper>
    </div>
  );
}

export function MarkerVisual({ marker, hints, onCut }: { marker: ShownMarker } & Pick<StickyVisualProps, 'hints' | 'onCut'>) {
  if (marker.kind === 'ribbon') return <RibbonVisual marker={marker} />;
  if (marker.kind === 'tab') return <TabVisual marker={marker} />;
  return <StickyVisual marker={marker} hints={hints} onCut={onCut} />;
}
