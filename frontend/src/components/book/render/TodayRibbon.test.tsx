import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '../../../i18n';
import type { MarkerLook } from '../domain/markerLooks';
import { TodayRibbonControl } from './TodayRibbon';
import { newTurnDrive } from './turnDrive';
import { useRibbonDrag } from './useRibbonDrag';
import { useTurnGesture } from './useTurnGesture';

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

const look = { side: 'right', marker: { id: 'today', kind: 'ribbon', anchor: { frontMatter: 'contents' }, edge: 'top', offset: 50 } } as unknown as MarkerLook;
const finger = { pointerId: 4, pointerType: 'touch', button: 0 };
const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 };

function setup(selected: boolean) {
  const calls = { select: vi.fn(), move: vi.fn(), turn: vi.fn() };
  const drive = { current: newTurnDrive() };
  function Harness() {
    const drag = useRibbonDrag({ design: true, selected, x: 50, side: 'right', onSelect: calls.select, onMove: calls.move });
    const gesture = useTurnGesture({ enabled: () => true, canStep: () => true, onStart: calls.turn, onEdgeTap: vi.fn(), drive, context: { current: { hasSelection: false } } });
    return (
      <section data-testid="book" {...gesture}>
        <div data-testid="book-leaf-right">
          <div data-testid="book-page" data-mode="design" />
        </div>
        <TodayRibbonControl look={look} spread={false} label="Today" selected={selected} onSelect={calls.select} handlers={drag.handlers} />
      </section>
    );
  }
  render(<Harness />);
  return calls;
}

const drag = (ptr: typeof finger, dx: number) => {
  const ribbon = screen.getByTestId('today-ribbon');
  fireEvent.pointerDown(ribbon, { ...ptr, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(ribbon, { ...ptr, clientX: 200 + dx, clientY: 202 });
  fireEvent.pointerUp(ribbon, { ...ptr, clientX: 200 + dx, clientY: 202 });
};

describe('the today ribbon while designing', () => {
  /** A swipe swallows clicks until the next task. */
  afterEach(() => new Promise((resolve) => setTimeout(resolve, 0)));

  it('a finger swipe over it turns the page and does not select it', () => {
    const calls = setup(false);
    drag(finger, -60);
    expect(calls.turn).toHaveBeenCalledWith('next', expect.any(String));
    expect(calls.select).not.toHaveBeenCalled();
  });
  it('a tap selects it', () => {
    const calls = setup(false);
    drag(finger, 0);
    fireEvent.click(screen.getByTestId('today-ribbon'));
    expect(calls.select).toHaveBeenCalledOnce();
    expect(calls.turn).not.toHaveBeenCalled();
  });
  it('a mouse press selects it at once', () => {
    const calls = setup(false);
    drag(mouse, -60);
    expect(calls.select).toHaveBeenCalled();
    expect(calls.turn).not.toHaveBeenCalled();
  });
  it('once selected, a finger drags it instead of turning', () => {
    const calls = setup(true);
    drag(finger, -60);
    expect(calls.move).toHaveBeenCalledOnce();
    expect(calls.turn).not.toHaveBeenCalled();
  });
});
