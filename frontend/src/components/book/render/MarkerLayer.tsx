import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { MARKER_FADE_MS, MARKER_HIT_PX, MARKER_STYLE } from '../config/markers';
import { STICKY_SHAPE } from '../config/stickyDesigns';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from '../domain/bookMarkers';
import type { MarkerSlot } from '../domain/markerPlacement';
import { edgeBox, stickyHeightPct, type EdgeKind, type MarkerEdge } from '../domain/markerGeometry';
import { MARKER_CATALOG } from '../domain/catalog';
import { EditableText } from '../edit/EditableText';
import { RibbonVisual, StickyVisual, TabVisual } from './markers/MarkerVisual';

interface MarkerLayerProps {
  slots: readonly MarkerSlot[];
  /** Design mode: markers take presses. Elsewhere the layer is inert. */
  interactive: boolean;
  selectedId?: string | null;
  /** A page is turning: the markers fade out and take no presses. */
  turning?: boolean;
  /** The sticky whose text is being written in place, and how the book takes it. */
  editing?: MarkerEditing | null;
}

export interface MarkerEditing {
  id: string;
  onChange(text: string): void;
  onTitleChange(title: string): void;
  onBegin(): void;
  onCancel(): boolean;
  /** Leaving a field: its typing is one finished step. */
  onCommit(): void;
  /** Focus left the note: it is a plain note again. */
  onClose(): void;
}

/** Cuts a leaf's markers at its spine edge only; the other three sides stay open. */
const SPINE_CLIP = { left: 'inset(-100% -100% -100% 0)', right: 'inset(-100% 0 -100% -100%)' } as const;

const HIT = `calc(${MARKER_HIT_PX}px / var(${BOOK_SCALE_VAR}, 1))`;

/** Grows the press area to the touch size without growing the marker. */
function HitPad() {
  return (
    <span
      aria-hidden="true"
      className="absolute left-1/2 top-1/2"
      style={{ width: `max(100%, ${HIT})`, height: `max(100%, ${HIT})`, transform: 'translate(-50%, -50%)' }}
    />
  );
}

function Handle({ kind, label }: { kind: 'rotate' | 'resize'; label: string }) {
  const size = MARKER_STYLE.handle;
  const place: CSSProperties = kind === 'resize' ? { right: -size / 2, bottom: -size / 2 } : { left: '50%', top: -size * MARKER_STYLE.rotateLift, marginLeft: -size / 2 };
  return (
    <span
      role="button"
      aria-label={label}
      data-marker-handle={kind}
      className="absolute"
      style={{ ...place, width: size, height: size, borderRadius: kind === 'rotate' ? '50%' : MARKER_STYLE.handleRadius, background: 'var(--book-pop)', border: MARKER_STYLE.handleBorder, boxShadow: MARKER_STYLE.handleShadow, cursor: kind === 'rotate' ? 'grab' : 'nwse-resize', touchAction: 'none' }}
    >
      <HitPad />
    </span>
  );
}

function StickyEditor({ marker, editing }: { marker: JournalMarker; editing: MarkerEditing }) {
  const { t } = useTranslation();
  const field = { fallback: '', hintOpacity: STICKY_SHAPE.hintOpacity, as: 'div', onBegin: editing.onBegin, onCancel: editing.onCancel, onCommit: editing.onCommit } as const;
  return (
    <div
      className="absolute inset-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) editing.onClose();
      }}
    >
      <StickyVisual
        marker={marker}
        title={
          <EditableText
            {...field}
            value={marker.title ?? ''}
            max={MARKER_CATALOG.stickyTitleMax}
            label={t('book.markers.options.stickyTitle')}
            placeholder={t('book.stickyTitle')}
            testId="marker-sticky-title"
            className="block w-full overflow-hidden whitespace-nowrap"
            onChange={editing.onTitleChange}
          />
        }
        body={
          <EditableText
            {...field}
            value={marker.text ?? ''}
            max={MARKER_CATALOG.stickyTextMax}
            label={t('book.markers.options.stickyText')}
            placeholder={t('book.markers.options.stickyPlaceholder')}
            testId="marker-sticky-text"
            className="block min-h-full w-full whitespace-pre-wrap break-words"
            autoFocus
            onChange={editing.onChange}
          />
        }
      />
    </div>
  );
}

function MarkerView({ marker, interactive, selected, editing, rank }: { marker: JournalMarker; interactive: boolean; selected: boolean; editing?: MarkerEditing | null; rank: number }) {
  const { t } = useTranslation();
  const sticky = marker.kind === 'sticky';
  const box: CSSProperties = sticky
    ? { left: `${marker.x}%`, top: `${marker.y}%`, width: `${marker.w}%`, height: `${stickyHeightPct(marker.w ?? 0)}%`, transform: marker.rotation ? `rotate(${marker.rotation}deg)` : undefined }
    : (({ x, y, w, h }) => ({ left: x, top: y, width: w, height: h }))(edgeBox(marker.kind as EdgeKind, marker.edge as MarkerEdge, marker.offset ?? 50));
  const label = t(`book.markers.${marker.kind}`);
  return (
    <div
      data-testid={`marker-${marker.kind}`}
      data-marker-id={marker.id}
      data-marker-kind={marker.kind}
      data-selected={selected ? 'true' : undefined}
      role={interactive ? 'button' : undefined}
      aria-label={interactive ? label : undefined}
      aria-pressed={interactive ? selected : undefined}
      tabIndex={interactive ? (selected ? 0 : -1) : undefined}
      className={`absolute ${FOCUS}`}
      style={{ ...box, zIndex: sticky ? BOOK_LAYERS.stickies + (selected ? MARKER_CATALOG.max : rank) : BOOK_LAYERS.markers, pointerEvents: interactive ? 'auto' : 'none', touchAction: 'none', cursor: interactive ? 'grab' : undefined }}
    >
      {marker.kind === 'ribbon' ? (
        <RibbonVisual marker={marker} />
      ) : marker.kind === 'tab' ? (
        <TabVisual marker={marker} />
      ) : editing ? (
        <StickyEditor marker={marker} editing={editing} />
      ) : (
        <StickyVisual marker={marker} hints={interactive ? { title: t('book.stickyTitle'), body: t('book.markers.options.stickyPlaceholder') } : undefined} />
      )}
      {interactive && <HitPad />}
      {selected && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute" style={{ inset: -3, border: MARKER_STYLE.frame, borderRadius: 3 }} />
          {sticky && (
            <>
              <Handle kind="rotate" label={t('book.markers.rotate')} />
              <Handle kind="resize" label={t('book.markers.resize')} />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Ribbons, tabs and sticky notes of the book. They lie over both leaves in stage px, so a marker may overhang a page edge, and under the toolbox and the turn arrows. */
export function MarkerLayer({ slots, interactive, selectedId, turning = false, editing }: MarkerLayerProps) {
  return (
    <div
      data-testid="marker-layer"
      className="pointer-events-none absolute inset-0 transition-opacity motion-reduce:transition-none"
      style={{ opacity: turning ? 0 : 1, visibility: turning ? 'hidden' : 'visible', transitionDuration: `${MARKER_FADE_MS}ms` }}
    >
      {slots.map((slot) => (
        <div
          key={slot.index}
          data-marker-leaf={slot.index}
          data-marker-leaf-key={slot.leafKey}
          className="pointer-events-none absolute"
          style={{ left: BOOK_FRAME.margin + slot.index * PAGE_W, top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H, ...(slot.clip && { clipPath: SPINE_CLIP[slot.clip], zIndex: BOOK_LAYERS.stickies }) }}
        >
          {slot.markers.map((marker, at) => (
            <MarkerView key={marker.id} rank={slot.ranks?.[marker.id] ?? at} marker={marker} interactive={interactive} selected={interactive && marker.id === selectedId} editing={editing?.id === marker.id ? editing : null} />
          ))}
        </div>
      ))}
    </div>
  );
}
