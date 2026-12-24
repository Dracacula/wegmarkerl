import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { MARKER_NUDGE_PCT } from '../config/markers';
import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { JournalMarker } from '../domain/bookMarkers';
import { todayLeafIndex } from '../domain/bookNavigation';
import { leafIndexOf, type BookLeaf } from '../domain/bookSequence';
import { lookAt, settledOffset, type PlacedMarker } from '../domain/markerLooks';
import { anchorLeafKey } from '../domain/markerPlacement';
import { ribbonXAt } from '../domain/ribbonPlacement';
import { pageSideOf } from '../domain/spine';
import type { BookMode } from '../domain/stageScale';
import { TodayRibbonControl } from '../render/TodayRibbon';
import type { useRibbonDrag } from '../render/useRibbonDrag';

interface Options {
  sequence: readonly BookLeaf[];
  trips: readonly JournalTripDto[];
  today: string;
  view: { left?: BookLeaf; right?: BookLeaf };
  mode: BookMode;
  pageIdOf(leaf: BookLeaf): string | undefined;
  dayIdOf(leaf: BookLeaf): string | undefined;
}

interface ControlState {
  design: boolean;
  turning: boolean;
  placed: readonly PlacedMarker[];
  restIndex: number;
  selected: boolean;
  onSelect(): void;
  handlers: ReturnType<typeof useRibbonDrag>['handlers'];
}

export function useTodayRibbon({ sequence, trips, today, view, mode, pageIdOf, dayIdOf }: Options) {
  const { t } = useTranslation();
  const leaf = sequence[todayLeafIndex(sequence, trips, dayIdOf, today)] as BookLeaf | undefined;
  const side = leaf ? pageSideOf(leaf.key, sequence) : 'right';
  const open = leaf !== undefined && [view.left, view.right].includes(leaf);
  const dayId = leaf && dayIdOf(leaf);
  const dayNumber = trips.flatMap((trip) => trip.days ?? []).find((day) => day.dayId === dayId)?.dayNumber;
  const label = dayNumber == null ? t('book.ribbon.tip.today') : t('book.ribbon.tip.todayDay', { day: dayNumber });
  const placedRef = useRef<readonly PlacedMarker[]>([]);

  /** Call during render: `settle` and `stepped` read the markers as last drawn. */
  const track = (placed: readonly PlacedMarker[]) => {
    placedRef.current = placed;
  };
  const settle = (marker: JournalMarker, dir?: 1 | -1): JournalMarker => {
    const leafKey = marker.kind === 'ribbon' ? anchorLeafKey(marker, sequence, pageIdOf) : undefined;
    if (leafKey === undefined) return marker;
    const from = placedRef.current.find((entry) => entry.marker.id === marker.id)?.marker.offset ?? marker.offset ?? 50;
    const offset = dir ? from + dir * MARKER_NUDGE_PCT : (marker.offset ?? 50);
    return { ...marker, offset: settledOffset({ id: marker.id, offset, leafIndex: leafIndexOf(sequence, leafKey) }, placedRef.current, mode, dir && { from, dir }) };
  };
  const stepped = (dir: 1 | -1): number => {
    const own = placedRef.current.find((entry) => entry.marker.today);
    const from = own?.marker.offset ?? 50;
    const step = (RIBBON.nudgePx / PAGE_W) * 100;
    return own ? ribbonXAt(settledOffset({ id: own.marker.id, offset: from + dir * step, leafIndex: own.leafIndex }, placedRef.current, mode, { from, dir }), side) : 0;
  };

  const control = ({ design, turning, placed, restIndex, selected, onSelect, handlers }: ControlState) => {
    const mark = open && !turning ? placed.find((entry) => entry.marker.today) : undefined;
    if (!mark) return null;
    return design ? (
      <TodayRibbonControl look={lookAt(mark, restIndex, mode)} spread={mode === 'spread'} label={label} selected={selected} onSelect={onSelect} handlers={handlers} />
    ) : (
      <span data-testid="today-ribbon-label" className="sr-only">
        {label}
      </span>
    );
  };

  return { leaf, side, open, label, track, settle, stepped, control };
}
