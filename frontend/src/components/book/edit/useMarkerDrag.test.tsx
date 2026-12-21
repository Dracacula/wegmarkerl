import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import '../../../i18n';
import type { JournalMarker } from '../domain/bookMarkers';
import { MARKER_CATALOG } from '../domain/catalog';
import { MarkerLayer } from '../render/MarkerLayer';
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
  const calls = { select: vi.fn(), begin: vi.fn(), commit: vi.fn(), cancelEdit: vi.fn(), onTurnStart: vi.fn() };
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
    });
    latest.cancel = drag.cancel;
    const turn = useTurnGesture({ enabled: true, canStep: () => true, onStart: calls.onTurnStart, onEdgeTap: vi.fn(), drive, context: { current: { hasSelection: selectedId !== null } } });
    const { cancel: _cancel, ...handlers } = drag;
    return (
      <section
        data-testid="book"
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
          <div data-testid="book-page" data-mode="design" />
        </div>
        <MarkerLayer slots={[{ index: 0, markers }]} interactive={enabled} selectedId={selectedId} />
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
    const { calls, latest } = setup();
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

  it('stops a far drag at the 45 % overhang cap on both sides', () => {
    const { latest } = setup();
    press(stickyNode(), 250, 300);
    move(-4000, 300);
    release(-4000, 300);
    expect(stickyX(latest)).toBeCloseTo(-CAP * 20);
    press(stickyNode(), 250, 300);
    move(9000, 300);
    release(9000, 300);
    expect(stickyX(latest)).toBeCloseTo(100 - 20 + CAP * 20);
  });

  it('slides a ribbon along its edge and moves it to another edge when dragged near it', () => {
    const { latest } = setup();
    const node = screen.getByTestId('marker-ribbon');
    press(node, 246, 100);
    move(147.6, 100);
    release(147.6, 100);
    expect(latest.markers.find((m) => m.id === 'r1')).toMatchObject({ edge: 'top', offset: 30 });
    press(node, 147.6, 100);
    move(480, 330);
    move(485, 330);
    release(485, 330);
    expect(latest.markers.find((m) => m.id === 'r1')).toMatchObject({ edge: 'right' });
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
    const { calls, latest } = setup();
    press(stickyNode(), 250, 300);
    move(350, 300);
    expect(latest.cancel!()).toBe(true);
    expect(calls.cancelEdit).toHaveBeenCalledTimes(1);
    release(350, 300);
    expect(calls.commit).not.toHaveBeenCalled();
  });

  it('does not cancel when the touched child loses its implicit capture, but does when the book does', () => {
    const { calls } = setup();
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
