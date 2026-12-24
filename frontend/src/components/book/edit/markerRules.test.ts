import { describe, expect, it } from 'vitest';
import { MARKER_DROP_SLACK_PX } from '../config/markerKinds';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { leafUnder, movedMarker } from './markerDragRules';
import { droppedMarker, nudgedEdgeMarker } from './markerSessionRules';

const rect = (left: number) => ({ left, top: 0, right: left + 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
const leafNode = (left: number) => ({ getBoundingClientRect: () => rect(left) }) as HTMLElement;
const ribbon = { id: 'r', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50 } as JournalMarker;

it('a tile lands on the first leaf within the slack, else nowhere', () => {
  const [a, b] = [leafNode(0), leafNode(300)];
  expect(leafUnder([a, b], { clientX: 300 - MARKER_DROP_SLACK_PX, clientY: 50 })?.node).toBe(b);
  expect(leafUnder([a, b], { clientX: 200, clientY: 50 })).toBeUndefined();
});

it('a tab dragged to another edge starts sliding from there', () => {
  const tab = { id: 't', kind: 'tab', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50 } as JournalMarker;
  const grab = { marker: tab, leafKey: 'k', leaf: rect(0), centre: { x: 0, y: 0 }, start: { x: 50, y: 0 }, base: { edge: 'top' as const, offset: 50, pointer: { x: 50, y: 0 } } };
  const step = movedMarker(grab, { clientX: 99, clientY: 50 });
  expect(step.base).toMatchObject({ edge: step.patch.edge, pointer: { x: 99, y: 50 } });
  expect(step.patch.edge).not.toBe('top');
  expect(movedMarker(grab, { clientX: 60, clientY: 0 }).base).toBeUndefined();
});

describe('keyboard and tray placement', () => {
  it('a drop on a leaf that is gone adds nothing', () => {
    expect(droppedMarker('sticky', 'gone', { x: 1, y: 1 }, { sequence: [] as BookLeaf[], pageIdOf: () => undefined, sideOf: () => 'left', place: (box) => ({ box }) })).toBeNull();
  });

  it('only a sideways nudge asks a ribbon to settle in its direction', () => {
    const dirs: unknown[] = [];
    const settle = (m: JournalMarker, dir?: 1 | -1) => (dirs.push(dir), { ...m, offset: 7 } as JournalMarker);
    expect(nudgedEdgeMarker(ribbon, [-1, 0], settle)).toMatchObject({ offset: 7 });
    nudgedEdgeMarker(ribbon, [0, 1], settle);
    expect(dirs).toEqual([-1]);
  });
});
