import { useCallback, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { MARKER_HIT_PX, MARKER_STYLE } from '../config/markers';
import { STICKY_SHAPE } from '../config/stickyDesigns';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from '../domain/bookMarkers';
import { MARKER_CATALOG } from '../domain/catalog';
import type { LeafSide } from '../domain/markerAdd';
import { edgesShownPast, lookAt, movingBetween, type MarkerLook, type PeekSide, type PlacedMarker, type ShownMarker } from '../domain/markerLooks';
import type { BookMode } from '../domain/stageScale';
import { EditableText } from '../controls/EditableText';
import { aroundClip, markerBox, NOTHING, SPINE_CLIP } from './markerBox';
import { MARKER_TURN_LAYER, MARKER_TURN_SLOT, TURNING_SLOT_STYLE, type MarkerPhase } from './markerTurn';
import { NoteCutTag } from './elements/NoteMarks';
import { ReadTrigger } from './overflow/ReadTrigger';
import { useBookActions } from './BookActionsContext';
import { MarkerPress, MarkerTip } from './MarkerPress';
import { MarkerVisual, StickyVisual } from './markers/MarkerVisual';
import type { MarkerTurn } from './useBookTurning';

interface MarkerLayerProps {
  placed: readonly PlacedMarker[];
  openIndex: number;
  mode: BookMode;
  leaves: { left?: { key: string }; right?: { key: string } };
  leftVoid: boolean;
  turn: MarkerTurn | null;
  interactive: boolean;
  selectedId?: string | null;
  editing?: MarkerEditing | null;
  labelOf(entry: PlacedMarker): string;
  onOpen(leafKey: string): void;
}

export interface MarkerEditing {
  id: string;
  onChange(text: string): void;
  onTitleChange(title: string): void;
  onBegin(): void;
  onCancel(): boolean;
  onCommit(): void;
  onClose(): void;
}

const HIT = `calc(${MARKER_HIT_PX}px / var(${BOOK_SCALE_VAR}, 1))`;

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

function MarkerView({ marker, look, live, interactive, selected, editing }: { marker: JournalMarker; look: ShownMarker; live: boolean; interactive: boolean; selected: boolean; editing?: MarkerEditing | null }) {
  const { t } = useTranslation();
  const sticky = marker.kind === 'sticky';
  const openNote = useBookActions()?.openNote;
  const [overflows, setOverflows] = useState(false);
  const cut = live && sticky && !editing && overflows && Boolean(marker.text?.trim());
  return (
    <div
      data-testid={look.today ? 'today-ribbon-band' : `marker-${marker.kind}`}
      data-marker-id={look.today ? undefined : marker.id}
      data-marker-kind={marker.kind}
      data-selected={selected ? 'true' : undefined}
      {...(interactive && { role: 'button', 'aria-label': t(`book.markers.${marker.kind}`), 'aria-pressed': selected, tabIndex: selected ? 0 : -1 })}
      className={`absolute ${FOCUS}`}
      style={{ ...markerBox(look), pointerEvents: interactive ? 'auto' : 'none', touchAction: 'none', cursor: interactive ? 'grab' : undefined }}
    >
      {editing ? <StickyEditor marker={marker} editing={editing} /> : <MarkerVisual marker={look} hints={interactive ? { title: t('book.stickyTitle'), body: t('book.markers.options.stickyPlaceholder') } : undefined} onCut={setOverflows} />}
      {interactive && <HitPad />}
      {cut && !interactive && openNote && <ReadTrigger name={t('book.elements.noteReadAll')} open={(origin) => openNote(marker, origin)} />}
      {cut && interactive && (
        <div className="absolute inset-x-0 bottom-0 isolate h-0">
          <NoteCutTag elementId={marker.id} />
        </div>
      )}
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

function layerOf(entry: PlacedMarker, look: MarkerLook, openIndex: number, selected: boolean): number {
  const { max } = MARKER_CATALOG;
  if (look.marker.kind !== 'sticky') return look.marker.today && look.open ? BOOK_LAYERS.todayRibbon : look.open ? BOOK_LAYERS.stickies + max : BOOK_LAYERS.markers;
  if (look.open) return BOOK_LAYERS.stickies + max + 1 + (selected ? max : entry.rank);
  return BOOK_LAYERS.stickies + Math.max(0, max - 1 - Math.abs(entry.leafIndex - openIndex));
}

const reachesTabs = ({ sides }: MarkerLook): boolean => sides.includes('left') || sides.includes('right');

const PAGE_BOX: CSSProperties = { top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H };

/** A page turn restyles the markers and never remounts them. */
export function MarkerLayer({ placed, openIndex, mode, leaves, leftVoid, turn, interactive, selectedId, editing, labelOf, onOpen }: MarkerLayerProps) {
  const [tip, setTip] = useState<{ id: string; edge: PeekSide } | null>(null);
  if (tip && turn) setTip(null);
  const dismissTip = useCallback(() => setTip(null), []);
  const twoWide = mode === 'spread' && (openIndex > 0 || leftVoid);
  const leftOf = (side: LeafSide) => BOOK_FRAME.margin + (side === 'right' && twoWide ? PAGE_W : 0);
  const single = mode === 'single';
  const moves = turn ? movingBetween(openIndex, turn.to, mode) : () => false;
  /** On a single page a marker only comes or goes with its sheet, so it is drawn as it looks before that sheet is turned. */
  const unturned = turn ? Math.min(openIndex, turn.to) : openIndex;
  const entries = placed.map((entry) => {
    const moving = moves(entry);
    const at = single && moving ? unturned : openIndex;
    return { entry, moving, at, look: lookAt(entry, at, mode) };
  });
  const inPageOrder = [...entries].sort((a, b) => a.entry.leafIndex - b.entry.leafIndex);
  const tipped = tip && entries.find(({ entry }) => entry.marker.id === tip.id);
  const ribbonsAt = (side: LeafSide) => entries.filter(({ look }) => (single ? !look.gone : look.side === side) && look.marker.kind === 'ribbon').map(({ look }) => look.marker.offset ?? 0);

  const todayOpen = entries.find(({ look }) => look.open && look.marker.today)?.look;

  const clipOf = (look: MarkerLook, at: number) => {
    if (look.gone) return NOTHING;
    if (!look.open || turn) return aroundClip(look.side, at === 0 && !look.open, edgesShownPast(look.marker, look.side));
    return single && at !== 0 ? SPINE_CLIP[look.side] : undefined;
  };

  const clippedMarker = (entry: PlacedMarker, look: MarkerLook, live: boolean, at: number) => {
    const selected = live && interactive && entry.marker.id === selectedId;
    return (
      <div data-marker-leaf={live ? look.side : undefined} data-marker-leaf-key={live ? entry.leafKey : undefined} className="pointer-events-none absolute inset-0" style={{ clipPath: clipOf(look, at) }}>
        <MarkerView marker={entry.marker} look={look.marker} live={live} interactive={live && interactive && !entry.marker.today} selected={selected} editing={live && editing?.id === entry.marker.id ? editing : null} />
      </div>
    );
  };

  const slot = (entry: PlacedMarker, look: MarkerLook, at: number, moving: boolean, phase: MarkerPhase) => {
    const rides: MarkerPhase = single && turn?.to === 0 ? 'to' : phase;
    const live = phase === 'from' && look.open && !turn;
    const selected = live && interactive && entry.marker.id === selectedId;
    return (
      <div
        key={phase}
        data-marker-slot={phase}
        {...{ [MARKER_TURN_SLOT]: moving ? rides : undefined }}
        data-marker-open={look.open ? 'true' : undefined}
        data-marker-side={look.side}
        className="pointer-events-none absolute"
        style={{ ...PAGE_BOX, left: leftOf(moving && turn ? turn.pivot : look.side), zIndex: turn && phase === 'from' && !reachesTabs(look) ? BOOK_LAYERS.curl : layerOf(entry, look, openIndex, selected), ...(moving && TURNING_SLOT_STYLE) }}
      >
        {clippedMarker(entry, look, live, at)}
      </div>
    );
  };

  return (
    <div data-testid="marker-layer" data-book-markers="" {...{ [MARKER_TURN_LAYER]: '' }} className="pointer-events-none absolute inset-0">
      {(['left', 'right'] as const).map(
        (side) => leaves[side] && <div key={side} data-marker-leaf={side} data-marker-leaf-key={leaves[side].key} className="pointer-events-none absolute" style={{ ...PAGE_BOX, left: leftOf(side) }} />
      )}
      {entries.map(({ entry, look, at, moving }) => (
        <div key={entry.marker.id} className="contents">
          {slot(entry, look, at, moving, 'from')}
          {turn && moving && !single && slot(entry, lookAt(entry, turn.to, mode), turn.to, moving, 'to')}
        </div>
      ))}
      {inPageOrder.map(
        ({ entry, look }) =>
          !look.open &&
          look.sides.length > 0 && (
            <div key={entry.marker.id} className="pointer-events-none absolute" style={{ ...PAGE_BOX, left: leftOf(look.side), zIndex: layerOf(entry, look, openIndex, false) }}>
              <MarkerPress look={look} neighbours={ribbonsAt(look.side)} todayRibbon={single || todayOpen?.side === look.side ? todayOpen : undefined} mode={mode} label={labelOf(entry)} disabled={turn !== null} onOpen={() => onOpen(entry.leafKey)} onTip={(edge) => setTip(edge && { id: entry.marker.id, edge })} />
            </div>
          )
      )}
      {tip && tipped && !turn && !tipped.look.open && tipped.look.sides.includes(tip.edge) && <MarkerTip look={tipped.look} edge={tip.edge} label={labelOf(tipped.entry)} left={leftOf(tipped.look.side)} onDismiss={dismissTip} />}
    </div>
  );
}

export function PageMarkers({ placed, leafKey }: { placed: readonly PlacedMarker[]; leafKey: string }) {
  const own = placed.filter((entry) => entry.leafKey === leafKey).sort((a, b) => Number(a.marker.kind === 'sticky') - Number(b.marker.kind === 'sticky'));
  if (own.length === 0) return null;
  return (
    <div data-testid="page-markers" aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] overflow-hidden">
      {own.map(({ marker }) => (
        <div key={marker.id} className="absolute" style={markerBox(marker)}>
          <MarkerVisual marker={marker} />
        </div>
      ))}
    </div>
  );
}
