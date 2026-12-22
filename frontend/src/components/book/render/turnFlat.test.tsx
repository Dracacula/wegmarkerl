import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOK_FRAME, BOOK_LAYERS } from '../config/shell';
import { CoverBoardTurn } from './CoverBoard';
import { TurnLayer } from './TurnLayer';
import { newTurnDrive } from './turnDrive';

let frames: FrameRequestCallback[] = [];
const tick = (now: number) =>
  act(() => {
    const due = frames;
    frames = [];
    due.forEach((frame) => frame(now));
  });
const play = () => {
  tick(0);
  tick(5000);
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

const opacity = (id: string) => Number(screen.getByTestId(id).style.opacity);

describe('the last frame of a turn equals the flat page', () => {
  it('peel: no tint or turn shading, gutter shading on the landed page', () => {
    const done = vi.fn();
    render(
      <TurnLayer from={{}} to={{}} dir="next" driver="auto" mode="spread" grab="bottom" drive={{ current: newTurnDrive() }} renderLeaf={() => null} onDone={done} />
    );
    play();
    expect(done).toHaveBeenCalledWith(true);
    expect(opacity('turn-back-tint')).toBe(0);
    expect(opacity('turn-shade')).toBe(0);
    expect(opacity('turn-cast')).toBe(0);
    expect(opacity('turn-back-gutter')).toBe(1);
    expect(screen.getByTestId('turn-under-gutter')).toBeInTheDocument();
  });

  it('cover: no depth, page shading and page edges fully in', () => {
    render(
      <div data-testid="book-frame">
        <div data-turn-edges="" data-testid="edges" style={{ opacity: 0 }} />
        <CoverBoardTurn dir="open" mode="spread" driver="auto" drive={{ current: newTurnDrive() }} front={null} back={null} onDone={() => {}} />
      </div>
    );
    expect(opacity('edges')).toBe(0);
    play();
    expect(opacity('edges')).toBe(1);
    expect(opacity('board-back-gutter')).toBe(1);
    expect(screen.getByTestId('board-back').style.transform).toContain('translateZ(0px)');
  });

  it('cover: the board swings on the spine, so its landed face lies on the left page', () => {
    render(<CoverBoardTurn dir="open" mode="spread" driver="auto" drive={{ current: newTurnDrive() }} front={null} back={null} onDone={() => {}} />);
    const board = screen.getByTestId('board-back').parentElement!;
    expect(board.style.left).toBe(`${-BOOK_FRAME.margin}px`);
    expect(board.style.transformOrigin).toBe(`${BOOK_FRAME.margin}px 50%`);
  });

  it('a turning page stays under the chapter tabs, so they do not pop over it at the end', () => {
    render(
      <>
        <TurnLayer from={{}} to={{}} dir="next" driver="auto" mode="spread" grab="bottom" drive={{ current: newTurnDrive() }} renderLeaf={() => null} onDone={() => {}} />
        <CoverBoardTurn dir="open" mode="spread" driver="auto" drive={{ current: newTurnDrive() }} front={null} back={null} onDone={() => {}} />
      </>
    );
    for (const id of ['book-turn', 'book-board']) {
      const z = Number(screen.getByTestId(id).style.zIndex);
      expect(z).toBeGreaterThan(BOOK_LAYERS.curl);
      expect(z).toBeLessThan(BOOK_LAYERS.chapterTabs);
    }
  });

  it('closing starts from the flat page', () => {
    render(
      <div data-testid="book-frame">
        <div data-turn-edges="" data-testid="edges" />
        <CoverBoardTurn dir="close" mode="spread" driver="auto" drive={{ current: newTurnDrive() }} front={null} back={null} onDone={() => {}} />
      </div>
    );
    expect(opacity('edges')).toBe(1);
    expect(screen.getByTestId('board-back').style.transform).toContain('translateZ(0px)');
  });

  it('peel: every frame only moves and fades layers, nothing on the pages is painted again', () => {
    render(
      <TurnLayer from={{}} to={{}} dir="next" driver="auto" mode="spread" grab="bottom" drive={{ current: newTurnDrive() }} renderLeaf={() => null} onDone={() => {}} />
    );
    const PAINTS = ['clip-path', 'filter', 'width', 'height', 'left', 'top', 'box-shadow', 'background'];
    const nodes = Array.from(screen.getByTestId('book-turn').querySelectorAll<HTMLElement>('*'));
    const painted = () => nodes.map((node) => PAINTS.map((name) => node.style.getPropertyValue(name)).join('|'));
    tick(0);
    tick(150);
    const [before, transform] = [painted(), screen.getByTestId('turn-back').style.transform];
    tick(250);
    expect(screen.getByTestId('turn-back').style.transform).not.toBe(transform);
    expect(painted()).toEqual(before);
  });
});
