import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MARKER_NUDGE_COMMIT_MS } from '../config/markers';
import type { JournalMarker, JournalMarkerKind } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { createClientId } from '../domain/chapterDocument';
import { addTargetFor, markersFull, newMarker } from '../domain/markerAdd';
import type { StickyBox } from '../domain/markerGeometry';
import { pageSideOf, placeSticky } from '../domain/spine';
import { anchorLeafKey } from '../domain/markerPlacement';
import type { MarkerEditing } from '../render/MarkerLayer';
import type { BookEdits } from '../state/editingApi';
import { useMarkerDrag } from './useMarkerDrag';
import type { UseBookResult } from '../state/useBook';
import { MARKER } from '../selectors';
import { ARROW_DELTA } from '../domain/arrows';
import { useCoalescedCommit } from './useCoalescedCommit';
import { droppedMarker, nudgedEdgeMarker, nudgedSticky } from './markerSessionRules';
import { markerTrayTabs } from './markerTrayTabs';

interface Options {
  design: boolean;
  list: readonly JournalMarker[];
  edits: BookEdits;
  history: UseBookResult['history'];
  view: { left?: BookLeaf; right?: BookLeaf };
  sequence: readonly BookLeaf[];
  pageIdOf(leaf: BookLeaf): string | undefined;
  settle(marker: JournalMarker, dir?: 1 | -1): JournalMarker;
  onSelected(): void;
}

const FOCUSED_CONTROL = 'button, a[href], [role="button"], [role="tab"]';

const enterIsTaken = (target: EventTarget | null) => target instanceof Element && !!target.closest(FOCUSED_CONTROL) && !target.closest(MARKER);

export function useMarkerSession({ design, list, edits, history, view, sequence, pageIdOf, settle, onSelected }: Options) {
  const { t } = useTranslation();
  const [markerId, setMarkerId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [leadRequest, setLeadRequest] = useState(0);
  const nudge = useCoalescedCommit(history, 'marker', MARKER_NUDGE_COMMIT_MS);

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
    const marker = !full && droppedMarker(kind as JournalMarkerKind, leafKey, point, { sequence, pageIdOf, sideOf, place });
    if (marker) add(marker);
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

  const nudgeSelected = (selected: JournalMarker, delta: readonly [number, number]) => {
    if (selected.kind === 'sticky' && markerLeaf !== undefined) {
      edits.markers.patch(selected.id, nudgedSticky(selected, delta, markerLeaf, place));
      edits.markers.raise(selected.id);
    } else edits.markers.patch(selected.id, nudgedEdgeMarker(selected, delta, settle));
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
    nudge.touch();
    nudgeSelected(marker, delta);
    return true;
  };

  const tabs = markerTrayTabs({ t, marker, edits, leadRequest, full, canAdd: canAddTo, onAdd: addByTap });

  return { markerId: marker?.id ?? null, editing, tabs, reset, handleKey, drag: markerDrag };
}
