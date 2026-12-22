import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import '../../../i18n';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { placeSticky, pageSideOf } from '../domain/spine';
import { markerSlots } from '../domain/markerPlacement';
import { MarkerLayer } from '../render/MarkerLayer';
import { useMarkerDrag } from './useMarkerDrag';

beforeAll(() => {
  if (typeof globalThis.PointerEvent !== 'undefined') return;
  class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? 'mouse';
    }
  }
  Object.defineProperty(globalThis, 'PointerEvent', { configurable: true, writable: true, value: TestPointerEvent });
});

const LEAF = { left: 0, top: 0, right: 492, bottom: 664, width: 492, height: 664, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
const sequence = [
  { key: 'cover', kind: 'cover', number: null, upcoming: false },
  { key: 'l', kind: 'day', tripId: 't', number: 1, upcoming: false },
  { key: 'r', kind: 'day', tripId: 't', number: 2, upcoming: false },
] as BookLeaf[];
const pageIdOf = (l: BookLeaf) => l.key;
const sticky = { id: 's1', kind: 'sticky', anchor: { chapterTripId: 't', pageId: 'l' }, x: 60, y: 40, w: 20, rotation: 0, text: '', tint: 'butter' } as JournalMarker;

function setup() {
  const calls = { begin: vi.fn(), commit: vi.fn(), raise: vi.fn() };
  const latest: { markers: JournalMarker[] } = { markers: [] };
  function Harness() {
    const [markers, setMarkers] = useState<JournalMarker[]>([sticky]);
    latest.markers = markers;
    const { cancel: _c, active: _a, ...handlers } = useMarkerDrag({
      enabled: true,
      markers,
      selectedId: 's1',
      select: () => {},
      patch: (id, patch) => setMarkers((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))),
      begin: calls.begin,
      commit: calls.commit,
      raise: calls.raise,
      cancelEdit: () => {},
      spine: {
        sideOf: (key) => pageSideOf(key, sequence),
        place: (box, key) => placeSticky(box, key, { sequence, visible: ['l', 'r'], pageIdOf }),
      },
    });
    const slots = markerSlots(markers, sequence, { left: sequence[1], right: sequence[2], leftVoid: false }, pageIdOf);
    return (
      <section data-testid="book" {...handlers}>
        <MarkerLayer slots={slots} interactive selectedId="s1" />
      </section>
    );
  }
  render(<Harness />);
  document.querySelectorAll<HTMLElement>('[data-marker-leaf]').forEach((n) => (n.getBoundingClientRect = () => LEAF));
  return { calls, latest };
}

const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 };
const node = () => screen.getByTestId('marker-sticky');
const move = (dx: number) => fireEvent.pointerMove(screen.getByTestId('book'), { ...mouse, clientX: dx, clientY: 0 });

describe('a sticky dragged across the spine', () => {
  it('changes page and back during one drag, as one undo step', () => {
    const { calls, latest } = setup();
    fireEvent.pointerDown(node(), { ...mouse, clientX: 0, clientY: 0 });
    move(246);
    expect(latest.markers[0].anchor).toEqual({ chapterTripId: 't', pageId: 'r' });
    expect(latest.markers[0].x).toBeCloseTo(10);
    move(49.2);
    expect(latest.markers[0].anchor).toEqual(sticky.anchor);
    expect(latest.markers[0].x).toBeCloseTo(70);
    move(246);
    fireEvent.pointerUp(screen.getByTestId('book'), { ...mouse, clientX: 246, clientY: 0 });
    expect(calls.begin).toHaveBeenCalledTimes(1);
    expect(calls.commit).toHaveBeenCalledTimes(1);
    expect(calls.raise).toHaveBeenCalledWith('s1');
  });
});
