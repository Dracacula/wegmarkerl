import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import '../../../i18n';
import type { JournalMarker } from '../domain/bookMarkers';
import { MARKER_CATALOG } from '../domain/catalog';
import { clampSticky } from '../domain/markerGeometry';
import { TestMarkerLayer } from '../render/markerLayer.testutil';
import { newTurnDrive } from '../render/turnDrive';
import { useTurnGesture } from '../render/useTurnGesture';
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
const { maxOverhangFraction: CAP } = MARKER_CATALOG;

const sticky = { id: 's1', kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 40, y: 40, w: 20, rotation: 0, text: 'hi', tint: 'butter' } as JournalMarker;
const ribbon = { id: 'r1', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50, colour: 'brass' } as JournalMarker;

function setup({ enabled = true, selected = null as string | null } = {}) {
  const calls = { tap: vi.fn(), drop: vi.fn(), select: vi.fn(), begin: vi.fn(), commit: vi.fn(), cancelEdit: vi.fn(), onTurnStart: vi.fn() };
  const latest: { markers: JournalMarker[]; cancel?: () => boolean } = { markers: [] };
  function Harness() {
    const [markers, setMarkers] = useState<JournalMarker[]>([sticky, ribbon]);
    const [selectedId, setSelectedId] = useState<string | null>(selected);
    const drive = useRef(newTurnDrive());
    latest.markers = markers;
    const drag = useMarkerDrag({
      enabled,
      markers,
      selectedId,
      select: (id) => {
        calls.select(id);
        setSelectedId(id);
      },
      patch: (id, patch) => setMarkers((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))),
      begin: calls.begin,
      commit: calls.commit,
      cancelEdit: calls.cancelEdit,
      onTap: calls.tap,
      onTileDrop: calls.drop,
      spine: { sideOf: () => 'right', place: (box) => ({ box: clampSticky(box, 'left') }) },
    });
    latest.cancel = drag.cancel;
    const turn = useTurnGesture({ enabled: () => true, canStep: () => true, onStart: calls.onTurnStart, onEdgeTap: vi.fn(), drive, context: { current: { hasSelection: selectedId !== null } } });
    const { cancel: _cancel, ...handlers } = drag;
    return (
      <section
        data-testid="book" data-book-root=""
        onPointerDown={(e) => {
          handlers.onPointerDown(e);
          turn.onPointerDown(e);
        }}
        onPointerMove={(e) => {
          handlers.onPointerMove(e);
          turn.onPointerMove(e);
        }}
        onPointerUp={(e) => {
          handlers.onPointerUp(e);
          turn.onPointerUp(e);
        }}
        onPointerCancel={handlers.onPointerCancel}
        onLostPointerCapture={handlers.onLostPointerCapture}
      >
        <div data-testid="book-leaf-right">
          <div data-testid="book-page" data-book-page="" data-mode="design" />
        </div>
        <button type="button" data-testid="tile" data-marker-tile="sticky">
          Sticky note
        </button>
        <TestMarkerLayer markers={markers} interactive={enabled} selectedId={selectedId} />
      </section>
    );
  }
  render(<Harness />);
  return { calls, latest };
}

const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 };
const finger = { pointerId: 5, pointerType: 'touch', button: 0 };
const press = (target: HTMLElement, x: number, y: number, ptr = mouse) => fireEvent.pointerDown(target, { ...ptr, clientX: x, clientY: y });
const move = (x: number, y: number, ptr = mouse) => fireEvent.pointerMove(screen.getByTestId('book'), { ...ptr, clientX: x, clientY: y });
const release = (x: number, y: number, ptr = mouse) => fireEvent.pointerUp(screen.getByTestId('book'), { ...ptr, clientX: x, clientY: y });
const stickyNode = () => screen.getByTestId('marker-sticky');
const stickyX = (latest: { markers: JournalMarker[] }) => latest.markers.find((m) => m.id === 's1')!.x!;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(LEAF);
});
afterEach(() => vi.restoreAllMocks());

describe('useMarkerDrag taps and tiles', () => {
  it('reports a press that did not move as a tap, once', () => {
    const { calls } = setup();
    press(stickyNode(), 250, 300);
    release(250, 300);
    expect(calls.tap).toHaveBeenCalledTimes(1);
    expect(calls.tap).toHaveBeenCalledWith('s1', false);
  });

  it('a tap on the selected marker says it was selected already', () => {
    const { calls } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300);
    release(250, 300);
    expect(calls.tap).toHaveBeenCalledWith('s1', true);
  });

  it('a finger swipe over an unselected marker turns the page and does not select it', () => {
    const { calls, latest } = setup();
    press(stickyNode(), 250, 300, finger);
    move(200, 305, finger);
    release(150, 305, finger);
    expect(calls.onTurnStart).toHaveBeenCalledTimes(1);
    expect(calls.select).not.toHaveBeenCalled();
    expect(calls.tap).not.toHaveBeenCalled();
    expect(calls.begin).not.toHaveBeenCalled();
    expect(stickyX(latest)).toBe(sticky.x);
  });

  it('a finger that wanders up or down from a marker selects nothing; a tap selects it once', () => {
    const { calls } = setup();
    press(stickyNode(), 250, 300, finger);
    move(252, 340, finger);
    release(252, 340, finger);
    expect(calls.select).not.toHaveBeenCalled();
    expect(calls.tap).not.toHaveBeenCalled();
    press(stickyNode(), 250, 300, finger);
    release(251, 301, finger);
    expect(calls.select).toHaveBeenCalledExactlyOnceWith('s1');
    expect(calls.tap).toHaveBeenCalledExactlyOnceWith('s1', false);
  });

  it('a mouse drag on an unselected marker selects it and leaves it in place', () => {
    const { calls, latest } = setup();
    press(stickyNode(), 250, 300);
    move(300, 310);
    release(300, 310);
    expect(calls.select).toHaveBeenCalledWith('s1');
    expect(calls.begin).not.toHaveBeenCalled();
    expect(calls.commit).not.toHaveBeenCalled();
    expect(stickyX(latest)).toBe(sticky.x);
    expect(calls.onTurnStart).not.toHaveBeenCalled();
  });

  it('marks the book as carrying only while the selected marker is dragged, and clears a leftover selection', () => {
    setup({ selected: 's1' });
    const removeAllRanges = vi.fn();
    vi.spyOn(window, 'getSelection').mockReturnValue({ removeAllRanges } as unknown as Selection);
    press(stickyNode(), 250, 300);
    expect(screen.getByTestId('book').dataset.carrying).toBeUndefined();
    move(300, 310);
    expect(screen.getByTestId('book').dataset.carrying).toBe('true');
    expect(removeAllRanges).toHaveBeenCalled();
    release(300, 310);
    expect(screen.getByTestId('book').dataset.carrying).toBeUndefined();
  });

  it('does not report a drag as a tap', () => {
    const { calls } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300);
    move(300, 310);
    release(300, 310);
    expect(calls.tap).not.toHaveBeenCalled();
  });

  it('does not report a press on a handle as a tap', () => {
    const { calls } = setup({ selected: 's1' });
    press(screen.getByRole('button', { name: /rotate/i }), 250, 300);
    release(250, 300);
    expect(calls.tap).not.toHaveBeenCalled();
  });

  it.each([
    ['mouse', mouse],
    ['finger', finger],
  ])('a %s drag from a tile drops the kind on the leaf under the pointer, as a point in page percent', (_name, ptr) => {
    const { calls } = setup();
    press(screen.getByTestId('tile'), 20, 20, ptr);
    move(120, 140, ptr);
    move(246, 332, ptr);
    release(246, 332, ptr);
    expect(calls.drop).toHaveBeenCalledTimes(1);
    expect(calls.drop).toHaveBeenCalledWith('sticky', 'cover', { x: 50, y: 50 });
    expect(calls.onTurnStart).not.toHaveBeenCalled();
  });

  it('a tile press that does not move adds nothing here: the click path handles it', () => {
    const { calls } = setup();
    press(screen.getByTestId('tile'), 20, 20);
    release(20, 20);
    expect(calls.drop).not.toHaveBeenCalled();
  });

  it('a drop far from every leaf adds nothing', () => {
    const { calls } = setup();
    press(screen.getByTestId('tile'), 20, 20);
    move(900, 900);
    release(900, 900);
    expect(calls.drop).not.toHaveBeenCalled();
  });

  it('removes the carried ghost when the drop ends, and when Escape cancels it', () => {
    const { latest } = setup();
    press(screen.getByTestId('tile'), 20, 20);
    move(120, 140);
    expect(document.querySelector('[data-marker-ghost]')).not.toBeNull();
    expect(latest.cancel!()).toBe(true);
    expect(document.querySelector('[data-marker-ghost]')).toBeNull();
    press(screen.getByTestId('tile'), 20, 20);
    move(120, 140);
    release(120, 140);
    expect(document.querySelector('[data-marker-ghost]')).toBeNull();
  });
});

describe('useMarkerDrag', () => {
  it('a press selects the marker and changes nothing else', () => {
    const { calls, latest } = setup();
    press(stickyNode(), 250, 300);
    release(250, 300);
    expect(calls.select).toHaveBeenCalledWith('s1');
    expect(calls.begin).not.toHaveBeenCalled();
    expect(calls.commit).not.toHaveBeenCalled();
    expect(stickyX(latest)).toBe(40);
  });

  it.each([
    ['mouse', mouse],
    ['finger', finger],
  ])('a %s drag moves the sticky, is one history step, and never turns the page', (_name, ptr) => {
    const { calls, latest } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300, ptr);
    move(280, 305, ptr);
    move(310, 310, ptr);
    release(310, 310, ptr);
    expect(stickyX(latest)).toBeCloseTo(40 + (60 / 492) * 100);
    expect(latest.markers.find((m) => m.id === 's1')!.y).toBeCloseTo(40 + (10 / 664) * 100);
    expect(calls.begin).toHaveBeenCalledTimes(1);
    expect(calls.commit).toHaveBeenCalledTimes(1);
    expect(calls.onTurnStart).not.toHaveBeenCalled();
  });

  it('a horizontal swipe over a selected sticky drags it and does not start a page turn', () => {
    const { calls } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300);
    move(150, 302);
    move(50, 304);
    release(50, 304);
    expect(calls.onTurnStart).not.toHaveBeenCalled();
  });

  it('stops a far drag half over the spine and at the 45 % cap on the outer side', () => {
    const { latest } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300);
    move(-4000, 300);
    release(-4000, 300);
    expect(stickyX(latest)).toBeCloseTo(-MARKER_CATALOG.spineOverhangFraction * 20);
    press(stickyNode(), 250, 300);
    move(9000, 300);
    release(9000, 300);
    expect(stickyX(latest)).toBeCloseTo(100 - 20 + CAP * 20);
  });

  it('slides a ribbon along the top and keeps it hanging there wherever it is dragged', () => {
    const { latest } = setup({ selected: 'r1' });
    const node = screen.getByTestId('marker-ribbon');
    press(node, 246, 100);
    move(147.6, 100);
    release(147.6, 100);
    expect(latest.markers.find((m) => m.id === 'r1')).toMatchObject({ edge: 'top', offset: 30 });
    press(node, 147.6, 100);
    move(480, 330);
    move(485, 330);
    release(485, 330);
    expect(latest.markers.find((m) => m.id === 'r1')).toMatchObject({ edge: 'top' });
  });

  it('rotates a selected sticky with its handle, within the catalog limit', () => {
    const { calls, latest } = setup({ selected: 's1' });
    const handle = document.querySelector<HTMLElement>('[data-marker-handle="rotate"]')!;
    press(handle, 246, 100);
    move(400, 300);
    release(400, 300);
    const { rotation } = latest.markers.find((m) => m.id === 's1')!;
    expect(rotation).not.toBe(0);
    expect(Math.abs(rotation!)).toBeLessThanOrEqual(MARKER_CATALOG.sticky.maxRotation);
    expect(calls.commit).toHaveBeenCalledTimes(1);
  });

  it('resizes with its single handle between the catalog minimum and maximum', () => {
    const { latest } = setup({ selected: 's1' });
    const handle = document.querySelector<HTMLElement>('[data-marker-handle="resize"]')!;
    press(handle, 300, 300);
    move(5000, 5000);
    release(5000, 5000);
    expect(latest.markers.find((m) => m.id === 's1')!.w).toBe(MARKER_CATALOG.sticky.maxW);
  });

  it('Escape mid-drag puts the sticky back and records nothing', () => {
    const { calls, latest } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300);
    move(350, 300);
    expect(latest.cancel!()).toBe(true);
    expect(calls.cancelEdit).toHaveBeenCalledTimes(1);
    release(350, 300);
    expect(calls.commit).not.toHaveBeenCalled();
  });

  it('does not cancel when the touched child loses its implicit capture, but does when the book does', () => {
    const { calls } = setup({ selected: 's1' });
    press(stickyNode(), 250, 300, finger);
    move(300, 300, finger);
    fireEvent.lostPointerCapture(stickyNode(), finger);
    move(330, 300, finger);
    expect(calls.cancelEdit).not.toHaveBeenCalled();
    fireEvent.lostPointerCapture(screen.getByTestId('book'), finger);
    expect(calls.cancelEdit).toHaveBeenCalledTimes(1);
  });

  it('is inert outside design mode', () => {
    const { calls } = setup({ enabled: false });
    press(stickyNode(), 250, 300);
    move(300, 300);
    release(300, 300);
    expect(calls.select).not.toHaveBeenCalled();
    expect(calls.begin).not.toHaveBeenCalled();
  });
});
