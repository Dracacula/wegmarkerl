import { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, Ribbon, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MARKER_NUDGE_COMMIT_MS, MARKER_NUDGE_PCT } from '../config/markers';
import { TRAY_PAGE_TABS } from '../config/tray';
import type { JournalMarker, JournalMarkerKind } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { createClientId } from '../domain/chapterDocument';
import { addTargetFor, markersFull, newMarker, newMarkerAt } from '../domain/markerAdd';
import { nudgeMarker, spineSideOf, stickyHeightPct, type StickyBox } from '../domain/markerGeometry';
import { pageSideOf, placeSticky } from '../domain/spine';
import { anchorLeafKey } from '../domain/markerPlacement';
import type { MarkerEditing } from '../render/MarkerLayer';
import { MarkerOptions } from './MarkerOptions';
import { MarkersTab } from './MarkersTab';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from '../state/editingApi';
import { useMarkerDrag } from './useMarkerDrag';
import { MARKER_CATALOG } from '../domain/catalog';
import type { UseBookResult } from '../state/useBook';

interface Options {
  design: boolean;
  list: readonly JournalMarker[];
  edits: BookEdits;
  history: UseBookResult['history'];
  /** The leaves on screen: a tap adds to the right one, else the left. */
  view: { left?: BookLeaf; right?: BookLeaf };
  sequence: readonly BookLeaf[];
  pageIdOf(leaf: BookLeaf): string | undefined;
  /** A ribbon at the nearest place free of other ribbons; with `dir`, the next one that way. Other markers stay as they are. */
  settle(marker: JournalMarker, dir?: 1 | -1): JournalMarker;
  /** A marker was selected: whatever else was selected is let go. */
  onSelected(): void;
}

const ARROW_DELTA: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const FOCUSED_CONTROL = 'button, a[href], [role="button"], [role="tab"]';
const MARKER_NODE = '[data-marker-id]';

/** Enter belongs to a focused button or tab, unless that is the marker itself. */
const enterIsTaken = (target: EventTarget | null) => target instanceof Element && !!target.closest(FOCUSED_CONTROL) && !target.closest(MARKER_NODE);

const KIND_ICON = { ribbon: Ribbon, tab: Bookmark, sticky: StickyNote } as const;

/** The book's markers while designing: selection, drag, tap and drop adds, the Markers tab, the selected marker's tab, in-place sticky text and keys. */
export function useMarkerSession({ design, list, edits, history, view, sequence, pageIdOf, settle, onSelected }: Options) {
  const { t } = useTranslation();
  const [markerId, setMarkerId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [leadRequest, setLeadRequest] = useState(0);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    },
    []
  );

  const select = useCallback(
    (id: string | null) => {
      setMarkerId(id);
      setEditingId(null);
      if (id) {
        onSelected();
        setLeadRequest((count) => count + 1);
      }
    },
    [onSelected]
  );

  const sideOf = (leafKey: string) => pageSideOf(leafKey, sequence);
  const place = (box: StickyBox, leafKey: string) => placeSticky(box, leafKey, { sequence, visible: [view.left?.key, view.right?.key], pageIdOf });

  const add = (marker: JournalMarker) => {
    edits.markers.add(settle(marker));
    select(marker.id);
  };

  const full = markersFull(list);
  const canAddTo = (kind: JournalMarkerKind) => addTargetFor(kind, view, pageIdOf) !== undefined;
  const addByTap = (kind: JournalMarkerKind) => {
    const target = addTargetFor(kind, view, pageIdOf);
    if (target && !full) add(newMarker(kind, target, list, createClientId(), (marker) => anchorLeafKey(marker, sequence, pageIdOf)));
  };
  const addByDrop = (kind: string, leafKey: string, point: { x: number; y: number }) => {
    const leaf = sequence.find((candidate) => candidate.key === leafKey);
    const target = leaf && addTargetFor(kind as JournalMarkerKind, { right: leaf }, pageIdOf);
    if (!target || full) return;
    const marker = newMarkerAt(kind as JournalMarkerKind, target.anchor, point, createClientId(), spineSideOf(sideOf(leafKey)));
    if (marker.kind !== 'sticky') return add(marker);
    const w = marker.w ?? 0;
    const placed = place({ x: point.x - w / 2, y: point.y - stickyHeightPct(w) / 2, w }, leafKey);
    add({ ...marker, ...placed.box, anchor: placed.anchor ?? marker.anchor });
  };

  const markerDrag = useMarkerDrag({
    enabled: design,
    markers: list,
    selectedId: markerId,
    select,
    patch: (id, patch) => {
      const moved = list.find((m) => m.id === id);
      const next = moved && settle({ ...moved, ...patch });
      edits.markers.patch(id, next?.kind === 'ribbon' ? { ...patch, offset: next.offset } : patch);
    },
    begin: edits.begin,
    commit: edits.markers.commit,
    cancelEdit: () => void edits.cancel(),
    raise: edits.markers.raise,
    spine: { sideOf, place },
    onTap: (id, wasSelected) => {
      if (wasSelected && list.find((m) => m.id === id)?.kind === 'sticky') setEditingId(id);
    },
    onTileDrop: addByDrop,
  });

  const marker = markerId ? list.find((m) => m.id === markerId) : undefined;
  const markerLeaf = marker && anchorLeafKey(marker, sequence, pageIdOf);
  const onScreen = markerLeaf !== undefined && [view.left?.key, view.right?.key].includes(markerLeaf);
  if (markerId && !onScreen) {
    setMarkerId(null);
    setEditingId(null);
  }
  const editing: MarkerEditing | null =
    marker && marker.kind === 'sticky' && editingId === marker.id
      ? {
          id: marker.id,
          onChange: (text) => edits.markers.setText(marker.id, text),
          onTitleChange: (title) => edits.markers.setTitle(marker.id, title),
          onBegin: edits.field.onBegin,
          onCancel: edits.field.onCancel,
          onCommit: edits.field.onCommit,
          onClose: () => setEditingId(null),
        }
      : null;

  const reset = () => {
    markerDrag.cancel();
    setMarkerId(null);
    setEditingId(null);
  };

  const handleKey = (event: KeyboardEvent): boolean => {
    if (event.key === 'Escape' && markerDrag.cancel()) return true;
    if (!marker) return false;
    if (event.key === 'Escape') {
      select(null);
      return true;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      edits.markers.remove(marker.id);
      select(null);
      return true;
    }
    if (event.key === 'Enter' && marker.kind === 'sticky' && !enterIsTaken(event.target)) {
      setEditingId(marker.id);
      return true;
    }
    const delta = ARROW_DELTA[event.key];
    if (!delta) return false;
    if (!nudgeTimer.current) history.commit('pending');
    else clearTimeout(nudgeTimer.current);
    if (marker.kind === 'sticky' && markerLeaf !== undefined) {
      const { box, anchor } = place({ x: (marker.x ?? 0) + delta[0] * MARKER_NUDGE_PCT, y: (marker.y ?? 0) + delta[1] * MARKER_NUDGE_PCT, w: marker.w ?? 0 }, markerLeaf);
      edits.markers.patch(marker.id, { x: box.x, y: box.y, ...(anchor && { anchor }) });
      edits.markers.raise(marker.id);
    } else {
      const patch = nudgeMarker(marker, delta[0], delta[1], MARKER_NUDGE_PCT);
      const dir = Math.sign(delta[0]) as 1 | -1 | 0;
      edits.markers.patch(marker.id, marker.kind === 'ribbon' && dir !== 0 ? { ...patch, offset: settle({ ...marker, ...patch }, dir).offset } : patch);
    }
    nudgeTimer.current = setTimeout(() => {
      nudgeTimer.current = null;
      history.commit('marker');
    }, MARKER_NUDGE_COMMIT_MS);
    return true;
  };

  const Icon = marker ? KIND_ICON[marker.kind] : null;
  const tabs: TrayPageTab[] = [
    {
      id: TRAY_PAGE_TABS.markers,
      pageId: TRAY_PAGE_TABS.markers,
      passive: true,
      label: t('book.markers.tray.tab'),
      icon: <Bookmark aria-hidden="true" width={15} height={15} />,
      render: ({ touch, wrap }) => <MarkersTab touch={touch} wrap={wrap} full={full} canAdd={canAddTo} onAdd={addByTap} />,
    },
  ];
  if (marker && Icon) {
    tabs.unshift({
      id: TRAY_PAGE_TABS.marker,
      pageId: TRAY_PAGE_TABS.marker,
      lead: { request: leadRequest },
      label: t(`book.markers.name.${marker.kind}`),
      icon: <Icon aria-hidden="true" width={15} height={15} style={{ color: marker.kind === 'sticky' ? `var(--book-sticky-${marker.tint ?? MARKER_CATALOG.stickyTints[0]})` : `var(--book-tab-${marker.colour ?? 'brass'})` }} />,
      render: ({ touch, wrap }) => <MarkerOptions marker={marker} edits={edits} touch={touch} wrap={wrap} />,
    });
  }

  return { markerId: marker?.id ?? null, editing, tabs, reset, handleKey, drag: markerDrag };
}
