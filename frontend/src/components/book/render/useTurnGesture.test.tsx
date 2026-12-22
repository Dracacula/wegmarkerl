import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

function setup(context: { design: boolean; hasSelection: boolean } = { design: false, hasSelection: false }) {
  const onStart = vi.fn();
  const onEdgeTap = vi.fn();
  const drive = { current: newTurnDrive() };
  function Harness() {
    const gesture = useTurnGesture({ enabled: true, canStep: () => true, onStart, onEdgeTap, drive, context: { current: { hasSelection: context.hasSelection } } });
    return (
      <section data-testid="book" {...gesture}>
        <div data-testid="book-leaf-right">
          <div data-testid="book-page" data-mode={context.design ? 'design' : 'read'}>
            <div data-testid="paper-child" />
            <div data-testid="el" data-element-id="e1" />
            <div data-testid="marker" data-marker-id="m1" />
            <textarea data-testid="note-text" />
          </div>
        </div>
        <button data-testid="book-turn-next" data-turn-through="true" />
        <button data-testid="book-turn-prev" data-turn-through="true" />
        <button data-testid="flags" data-turn-through="true" data-yields-to-items="true" />
      </section>
    );
  }
  render(<Harness />);
  return { onStart, onEdgeTap, drive };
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

describe('useTurnGesture turn intent', () => {
  const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 };
  const finger = { pointerId: 7, pointerType: 'touch', button: 0 };
  const swipe = (target: string, ptr = finger) => {
    fireEvent.pointerDown(screen.getByTestId(target), { ...ptr, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...ptr, clientX: 250, clientY: 402 });
  };

  it('design mode: a swipe from an element never turns', () => {
    const { onStart } = setup({ design: true, hasSelection: false });
    swipe('el');
    expect(onStart).not.toHaveBeenCalled();
  });
  it('design mode: a swipe on empty paper turns when nothing is selected', () => {
    const { onStart } = setup({ design: true, hasSelection: false });
    swipe('paper-child');
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
  });
  it('design mode: with a selection, a swipe on empty paper does not turn', () => {
    const { onStart } = setup({ design: true, hasSelection: true });
    swipe('paper-child');
    expect(onStart).not.toHaveBeenCalled();
  });
  it.each([
    ['design', true],
    ['read', false],
  ])('%s mode: a swipe from a marker never turns, with a mouse or a finger', (_mode, design) => {
    const { onStart } = setup({ design, hasSelection: false });
    swipe('marker', mouse);
    swipe('marker');
    expect(onStart).not.toHaveBeenCalled();
  });
  it('a swipe never turns while text is being edited', () => {
    const { onStart } = setup();
    screen.getByTestId('note-text').focus();
    swipe('paper-child');
    expect(onStart).not.toHaveBeenCalled();
  });
  it('a swipe from inside the text field does not turn', () => {
    const { onStart } = setup();
    swipe('note-text');
    expect(onStart).not.toHaveBeenCalled();
  });

  describe('mouse and pen', () => {
    it.each([
      ['read', false],
      ['design', true],
    ])('%s mode: a drag in the middle of the paper does not turn', (_mode, design) => {
      const { onStart } = setup({ design, hasSelection: false });
      swipe('paper-child', mouse);
      swipe('el', mouse);
      swipe('paper-child', { ...mouse, pointerType: 'pen' });
      expect(onStart).not.toHaveBeenCalled();
    });

    it('a drag from the curl turns, also with a selection', () => {
      const { onStart } = setup({ design: true, hasSelection: true });
      swipe('book-turn-next', mouse);
      expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
    });

    it('a curl only turns its own way', () => {
      const { onStart } = setup();
      swipe('book-turn-prev', mouse);
      expect(onStart).not.toHaveBeenCalled();
    });

    it('shows the grabbing cursor while the corner is held', () => {
      setup();
      swipe('book-turn-next', mouse);
      const book = screen.getByTestId('book');
      expect(book.style.cursor).toBe('grabbing');
      fireEvent.pointerUp(book, { ...mouse, clientX: 100, clientY: 400 });
      expect(book.style.cursor).toBe('');
    });
  });

  describe('from the chapter flags beside the page', () => {
    const over = (...ids: string[]) => {
      document.elementsFromPoint = () => ids.map((id) => screen.getByTestId(id));
    };
    afterEach(() => {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    });

    it('a swipe turns the page', () => {
      const { onStart } = setup();
      over('flags', 'paper-child');
      swipe('flags', { pointerId: 7, pointerType: 'touch', button: 0 });
      expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
    });
    it('design mode: a swipe over an item leaves the press to the item', () => {
      const { onStart } = setup({ design: true, hasSelection: false });
      over('flags', 'el');
      swipe('flags', { pointerId: 7, pointerType: 'touch', button: 0 });
      expect(onStart).not.toHaveBeenCalled();
    });
  });

  describe('edge tap', () => {
    const t = { pointerId: 3, pointerType: 'touch', button: 0 };
    const box = { left: 0, top: 0, right: 400, bottom: 600, width: 400, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    const tapAt = (x: number, target = 'paper-child', ptr = t) => {
      fireEvent.pointerDown(screen.getByTestId(target), { ...ptr, clientX: x, clientY: 300 });
      fireEvent.pointerUp(screen.getByTestId('book'), { ...ptr, clientX: x, clientY: 300 });
    };
    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(box);
    });
    afterEach(() => vi.restoreAllMocks());

    it('a touch tap on empty paper near the outer right edge turns next', () => {
      const { onEdgeTap } = setup();
      tapAt(390);
      expect(onEdgeTap).toHaveBeenCalledWith('next');
    });
    it('a tap on a control that lets swipes through belongs to the control', () => {
      const { onEdgeTap } = setup();
      tapAt(390, 'flags');
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
    it('a tap in the middle does not turn', () => {
      const { onEdgeTap } = setup();
      tapAt(200);
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
    it('a tap on an element near the edge does not turn', () => {
      const { onEdgeTap } = setup();
      tapAt(390, 'el');
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
    it('a tap on a marker near the edge does not turn', () => {
      const { onEdgeTap } = setup();
      tapAt(390, 'marker');
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
    it('a mouse click near the edge does not turn', () => {
      const { onEdgeTap } = setup();
      tapAt(390, 'paper-child', { pointerId: 1, pointerType: 'mouse', button: 0 });
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
    it('in design mode, a tap near the edge with a selection only deselects', () => {
      const { onEdgeTap } = setup({ design: true, hasSelection: true });
      tapAt(390);
      expect(onEdgeTap).not.toHaveBeenCalled();
    });
  });
});
