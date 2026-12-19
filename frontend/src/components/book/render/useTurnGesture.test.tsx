import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { newTurnDrive } from './turnDrive';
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

function setup() {
  const onStart = vi.fn();
  const drive = { current: newTurnDrive() };
  function Harness() {
    const gesture = useTurnGesture({ enabled: true, canStep: () => true, onStart, drive });
    return (
      <section data-testid="book" {...gesture}>
        <div data-testid="book-page">
          <div data-testid="paper-child" />
        </div>
      </section>
    );
  }
  render(<Harness />);
  return { onStart, drive };
}

const touch = { pointerId: 7, pointerType: 'touch', button: 0 };

describe('useTurnGesture implicit touch capture', () => {
  it('a lostpointercapture from the child the touch landed on does not cancel the swipe', () => {
    const { onStart, drive } = setup();
    const child = screen.getByTestId('paper-child');
    const book = screen.getByTestId('book');
    fireEvent.pointerDown(child, { ...touch, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(book, { ...touch, clientX: 250, clientY: 402 });
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
    fireEvent.lostPointerCapture(child, touch);
    fireEvent.pointerMove(book, { ...touch, clientX: 150, clientY: 402 });
    fireEvent.pointerUp(book, { ...touch, clientX: 150, clientY: 402 });
    expect(drive.current.release).toEqual({ vx: expect.any(Number), cancelled: false });
  });

  it('losing the capture held by the book itself still cancels', () => {
    const { drive } = setup();
    const book = screen.getByTestId('book');
    fireEvent.pointerDown(screen.getByTestId('paper-child'), { ...touch, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(book, { ...touch, clientX: 250, clientY: 402 });
    fireEvent.lostPointerCapture(book, touch);
    expect(drive.current.release?.cancelled).toBe(true);
  });
});
