import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../pointerEvent.testutil';
import { createPortal } from 'react-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { newTurnDrive } from './turnDrive';
import { useTurnGesture } from './useTurnGesture';

const text = vi.hoisted(() => ({ isOnText: vi.fn(() => false) }));
vi.mock('./textAt', () => text);

function setup(context: { design: boolean; hasSelection: boolean } = { design: false, hasSelection: false }, enabled: () => boolean = () => true) {
  const onStart = vi.fn();
  const onEdgeTap = vi.fn();
  const drive = { current: newTurnDrive() };
  function Harness() {
    const gesture = useTurnGesture({ enabled, canStep: () => true, onStart, onEdgeTap, drive, context: { current: { hasSelection: context.hasSelection } } });
    return (
      <section data-testid="book" data-book-root="" {...gesture}>
        <div data-testid="book-leaf-right">
          <div data-testid="book-page" data-book-page="" data-mode={context.design ? 'design' : 'read'}>
            <div data-testid="paper-child" />
            <div data-testid="el" data-element-id="e1" />
            <div data-testid="marker" data-marker-id="m1" />
            <div data-testid="idle-text" data-editable-text="true" data-no-book-swipe="true"><span contentEditable suppressContentEditableWarning /></div>
            <textarea data-testid="note-text" />
            <button data-testid="photo" data-turn-through="true" />
            <ul><li data-turn-through="true"><button data-testid="contents-chapter" /></li></ul>
            <button data-testid="stamp" data-drag-turns="true" />
            <button data-testid="button" />
            <a data-testid="link" href="#x" />
            {createPortal(<div data-book-page=""><button data-testid="menu-item" data-turn-through="true" /></div>, document.body)}
          </div>
        </div>
        <div data-marker-leaf="right"><div data-testid="marker-outside" data-marker-id="m2" /><div data-marker-id="m3"><button data-testid="marker-reads" data-turn-through="true" /></div></div>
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

  it.each(['el', 'marker', 'marker-outside', 'idle-text'])('design mode: a finger swipe that starts on %s turns the page', (target) => {
    const { onStart } = setup({ design: true, hasSelection: false });
    swipe(target);
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
  });
  it.each(['el', 'marker', 'idle-text'])('design mode: with a selection a finger on %s does not turn', (target) => {
    const { onStart } = setup({ design: true, hasSelection: true });
    swipe(target);
    expect(onStart).not.toHaveBeenCalled();
  });
  it.each([true, false])('a swipe that starts on a button of a contents row turns, a tap on it does not (designing: %s)', (design) => {
    const { onStart, onEdgeTap } = setup({ design, hasSelection: false });
    fireEvent.pointerDown(screen.getByTestId('contents-chapter'), { ...finger, clientX: 5, clientY: 400 });
    fireEvent.pointerUp(screen.getByTestId('book'), { ...finger, clientX: 5, clientY: 400 });
    expect(onStart).not.toHaveBeenCalled();
    expect(onEdgeTap).not.toHaveBeenCalled();
    swipe('contents-chapter');
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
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
  it('design mode: a mouse drag on a marker or an idle text field does not turn', () => {
    const { onStart } = setup({ design: true, hasSelection: false });
    swipe('marker', mouse);
    swipe('idle-text', mouse);
    expect(onStart).not.toHaveBeenCalled();
  });
  it('a swipe never turns while text is being edited', () => {
    const { onStart } = setup();
    screen.getByTestId('note-text').focus();
    swipe('paper-child');
    expect(onStart).not.toHaveBeenCalled();
  });
  it.each(['stamp', 'button', 'link', 'note-text'])('a finger tap on %s is its own press, a swipe from it turns the page', (target) => {
    const { onStart, onEdgeTap } = setup();
    fireEvent.pointerDown(screen.getByTestId(target), { ...finger, clientX: 5, clientY: 400 });
    fireEvent.pointerUp(screen.getByTestId('book'), { ...finger, clientX: 5, clientY: 400 });
    expect(onStart).not.toHaveBeenCalled();
    expect(onEdgeTap).not.toHaveBeenCalled();
    swipe(target);
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
  });
  it.each(['stamp', 'button', 'link'])('design mode: with a selection a swipe from %s does not turn', (target) => {
    const { onStart } = setup({ design: true, hasSelection: true });
    swipe(target);
    expect(onStart).not.toHaveBeenCalled();
  });
  it.each([['mouse', mouse], ['finger', finger]] as const)('a %s drag that starts on the reading button of a sticky marker turns the page', (_name, pointer) => {
    const { onStart } = setup();
    swipe('marker-reads', pointer);
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
  });
  it('a mouse drag that starts on a button or in a text field does not turn', () => {
    const { onStart } = setup();
    swipe('button', mouse);
    swipe('note-text', mouse);
    expect(onStart).not.toHaveBeenCalled();
  });
  it('a swipe in a menu that is drawn outside the book does not turn', () => {
    const { onStart } = setup();
    fireEvent.pointerDown(screen.getByTestId('menu-item'), { ...finger, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(screen.getByTestId('menu-item'), { ...finger, clientX: 250, clientY: 402 });
    expect(onStart).not.toHaveBeenCalled();
  });

  describe('mouse and pen', () => {
    afterEach(() => text.isOnText.mockReturnValue(false));
    const pen = { ...mouse, pointerType: 'pen' };

    it.each([
      ['mouse', mouse],
      ['pen', pen],
    ])('read mode: a %s drag from paper, an item or a photo turns', (_name, ptr) => {
      for (const target of ['paper-child', 'el', 'photo', 'stamp']) {
        const { onStart } = setup();
        swipe(target, ptr);
        expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
        cleanup();
      }
    });

    it('read mode: a drag that starts on readable text is left to the selection; a finger still turns', () => {
      text.isOnText.mockReturnValue(true);
      const { onStart } = setup();
      swipe('el', mouse);
      expect(onStart).not.toHaveBeenCalled();
      swipe('el');
      expect(onStart).toHaveBeenCalled();
    });

    it('design mode: a drag on empty paper turns, on an unselected item it does nothing', () => {
      text.isOnText.mockReturnValue(true);
      const { onStart } = setup({ design: true, hasSelection: false });
      swipe('el', mouse);
      expect(onStart).not.toHaveBeenCalled();
      swipe('paper-child', mouse);
      expect(onStart).toHaveBeenCalled();
    });

    it('design mode: with a selection a drag on empty paper only deselects', () => {
      const { onStart } = setup({ design: true, hasSelection: true });
      swipe('paper-child', mouse);
      expect(onStart).not.toHaveBeenCalled();
    });

    it('a pending turn drag selects nothing and drags no image; after release both work again', () => {
      setup();
      const paper = screen.getByTestId('paper-child');
      fireEvent.pointerDown(paper, { ...mouse, clientX: 300, clientY: 400 });
      for (const type of ['selectstart', 'dragstart']) expect(fireEvent(paper, new Event(type, { bubbles: true, cancelable: true }))).toBe(false);
      fireEvent.pointerUp(document.body, { ...mouse, clientX: 300, clientY: 400 });
      for (const type of ['selectstart', 'dragstart']) expect(fireEvent(paper, new Event(type, { bubbles: true, cancelable: true }))).toBe(true);
    });

    it('a press released outside the book leaves nothing to start later', () => {
      const { onStart } = setup();
      fireEvent.pointerDown(screen.getByTestId('paper-child'), { ...mouse, clientX: 300, clientY: 400 });
      fireEvent.pointerUp(document.body, { ...mouse, clientX: 300, clientY: 400 });
      fireEvent.pointerMove(screen.getByTestId('book'), { ...mouse, clientX: 100, clientY: 400 });
      expect(onStart).not.toHaveBeenCalled();
    });

    it.each([
      ['along the turn', 100, 400],
      ['downwards', 302, 500],
    ])('a drag on a photo %s does not open it', (_name, clientX, clientY) => {
      setup();
      const photo = screen.getByTestId('photo');
      const open = vi.fn();
      photo.addEventListener('click', open);
      fireEvent.pointerDown(photo, { ...mouse, clientX: 300, clientY: 400 });
      fireEvent.pointerMove(screen.getByTestId('book'), { ...mouse, clientX, clientY });
      fireEvent.pointerUp(screen.getByTestId('book'), { ...mouse, clientX, clientY });
      fireEvent.click(photo);
      expect(open).not.toHaveBeenCalled();
    });

    it('a click on paper does not turn', () => {
      const { onStart, onEdgeTap } = setup();
      fireEvent.pointerDown(screen.getByTestId('paper-child'), { ...mouse, clientX: 300, clientY: 400 });
      fireEvent.pointerUp(screen.getByTestId('book'), { ...mouse, clientX: 300, clientY: 400 });
      expect(onStart).not.toHaveBeenCalled();
      expect(onEdgeTap).not.toHaveBeenCalled();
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
    it('design mode: a swipe that starts over an item turns too', () => {
      const { onStart } = setup({ design: true, hasSelection: false });
      over('flags', 'el');
      swipe('flags', { pointerId: 7, pointerType: 'touch', button: 0 });
      expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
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

describe('useTurnGesture while the last page lands', () => {
  it('a swipe that begins before the let-go page knows where it lands starts as soon as it does', () => {
    let free = false;
    const { onStart, drive } = setup(undefined, () => free);
    drive.current.release = { vx: 1, cancelled: false };
    const book = screen.getByTestId('book');
    fireEvent.pointerDown(screen.getByTestId('paper-child'), { ...touch, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(book, { ...touch, clientX: 250, clientY: 400 });
    expect(onStart).not.toHaveBeenCalled();
    expect(drive.current.release).not.toBeNull();
    free = true;
    fireEvent.pointerMove(book, { ...touch, clientX: 240, clientY: 400 });
    expect(onStart).toHaveBeenCalledWith('next', expect.any(String));
  });

  it('a second finger on a page still held does nothing', () => {
    let free = false;
    const { onStart } = setup(undefined, () => free);
    const book = screen.getByTestId('book');
    fireEvent.pointerDown(screen.getByTestId('paper-child'), { ...touch, clientX: 300, clientY: 400 });
    free = true;
    fireEvent.pointerMove(book, { ...touch, clientX: 240, clientY: 400 });
    expect(onStart).not.toHaveBeenCalled();
  });
});
