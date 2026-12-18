import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PAGE_H, PAGE_W } from '../config/stage';
import { HOLD_EDGE_PX, HOLD_TURN_MS } from '../config/motion';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterTypes';
import { resolveDrop } from '../domain/reparent';
import { GuideStore } from './guideStore';
import { useDragController, type DragControllerOptions, type DropResult } from './useDragController';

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

const el = { id: 'e1', type: 'quote', text: 'q', x: 10, y: 10, w: 30, h: 20, rotation: 0, zIndex: 1 } as JournalElement;
const pageDoc = (id: string, elements: JournalElement[]) => ({ id, kind: 'custom', arrangedBy: 'auto', elements }) as JournalPageDocV2;
const doc = { version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages: [pageDoc('L', [el]), pageDoc('R', [])] } as unknown as JournalDocumentV2;
const TRIP = 't1';
const FRAME_MS = 20;

function Harness({ opts }: { opts: DragControllerOptions }) {
  const { cancel, ...handlers } = useDragController(opts);
  (globalThis as { __drag?: { cancel: typeof cancel } }).__drag = { cancel };
  return (
    <section data-testid="book" {...handlers}>
      <div data-testid="book-frame">
        {['L', 'R'].map((id) => (
          <div key={id} data-testid="book-page" data-mode="design" data-trip-id={TRIP} data-page-id={id}>
            {id === 'L' && <div data-element-id="e1" data-testid="el" />}
            {id === 'L' && <span data-handle="se" data-testid="handle" />}
          </div>
        ))}
      </div>
    </section>
  );
}

const lastDrag = () => (globalThis as unknown as { __drag: { cancel(): boolean } }).__drag;

function setup(overrides: Partial<DragControllerOptions> = {}) {
  const onCommit = vi.fn<(r: DropResult) => void>();
  const select = vi.fn();
  const onHoldEdge = vi.fn();
  const opts: DragControllerOptions = {
    enabled: true,
    selected: { tripId: TRIP, pageId: 'L', elementId: 'e1' },
    select,
    getDoc: () => doc,
    update: vi.fn(),
    commit: vi.fn(),
    onCommit,
    onHoldEdge,
    onTurn: vi.fn(),
    guides: new GuideStore(),
    ...overrides,
  };
  render(<Harness opts={opts} />);
  return { onCommit, select, onHoldEdge, opts };
}

const down = (x = 100, y = 100) => fireEvent.pointerDown(screen.getByTestId('el'), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, button: 0 });
const move = (x: number, y: number) => fireEvent.pointerMove(screen.getByTestId('book'), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y });
const up = (x: number, y: number) => fireEvent.pointerUp(screen.getByTestId('book'), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y });

describe('useDragController', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const page = (this as HTMLElement).dataset?.pageId;
      const left = page === 'R' ? PAGE_W : 0;
      return { left, top: 0, right: left + PAGE_W, bottom: PAGE_H, width: PAGE_W, height: PAGE_H, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('a press that moves under 3 px selects instead of dragging', () => {
    const { onCommit, select } = setup();
    down();
    move(102, 100);
    expect(screen.queryByTestId('carried-clone')).toBeNull();
    up(102, 100);
    expect(select).toHaveBeenCalledOnce();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('starts carrying from 3 px', () => {
    setup();
    down();
    move(103, 100);
    expect(screen.getByTestId('carried-clone')).toBeInTheDocument();
  });

  it('a drop on the other page reports that page and a box inside it', () => {
    const { onCommit } = setup();
    down(100, 100);
    move(300, 120);
    move(PAGE_W + 200, 200);
    up(PAGE_W + 200, 200);
    expect(onCommit).toHaveBeenCalledOnce();
    const result = onCommit.mock.calls[0][0];
    expect(result).toMatchObject({ elementId: 'e1', fromPageId: 'L', toPageId: 'R' });
    expect(result.box.w).toBe(el.w);
    const moved = resolveDrop(doc, { elementId: 'e1', fromPageId: 'L', originBox: result.originBox }, { pageId: 'R', box: result.box });
    expect(moved.pages[1].elements.map((e) => e.id)).toEqual(['e1']);
    expect(screen.queryByTestId('carried-clone')).toBeNull();
  });

  it('a drop outside every page returns the item to its origin and leaves the document unchanged', () => {
    const { onCommit } = setup();
    down(100, 100);
    move(130, 140);
    move(PAGE_W * 2 + 300, 200);
    up(PAGE_W * 2 + 300, 200);
    const result = onCommit.mock.calls[0][0];
    expect(result.toPageId).toBeNull();
    expect(result.box).toEqual(result.originBox);
    expect(resolveDrop(doc, { elementId: 'e1', fromPageId: 'L', originBox: result.originBox }, null)).toBe(doc);
  });

  it('holding at the outer edge turns once after HOLD_TURN_MS while the item stays carried', () => {
    const { onHoldEdge } = setup();
    down(100, 100);
    move(130, 140);
    move(PAGE_W * 2 - HOLD_EDGE_PX + 4, 300);
    vi.advanceTimersByTime(FRAME_MS);
    vi.advanceTimersByTime(HOLD_TURN_MS);
    expect(onHoldEdge).toHaveBeenCalledWith('next');
    expect(screen.getByTestId('carried-clone')).toBeInTheDocument();
  });

  it('a drop clears a pending hold; cancel returns the item with no commit and no timer left', () => {
    const { onCommit, onHoldEdge } = setup();
    down(100, 100);
    move(130, 140);
    move(PAGE_W * 2 - 5, 300);
    vi.advanceTimersByTime(FRAME_MS);
    expect(vi.getTimerCount()).toBe(1);
    up(PAGE_W * 2 - 5, 300);
    vi.advanceTimersByTime(HOLD_TURN_MS * 2);
    expect(onHoldEdge).not.toHaveBeenCalled();
    expect(onCommit).toHaveBeenCalledOnce();

    down(100, 100);
    move(130, 140);
    move(PAGE_W * 2 - 5, 300);
    vi.advanceTimersByTime(FRAME_MS);
    expect(vi.getTimerCount()).toBe(1);
    expect(lastDrag().cancel()).toBe(true);
    expect(screen.queryByTestId('carried-clone')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(onCommit).toHaveBeenCalledOnce();
    expect(lastDrag().cancel()).toBe(false);
  });

  it('Escape during a handle edit restores the pre-gesture document and writes no history entry', () => {
    let current = doc;
    const update = vi.fn((_t: string, fn: (d: JournalDocumentV2) => JournalDocumentV2) => {
      current = fn(current);
    });
    const commit = vi.fn();
    setup({ update, commit });
    fireEvent.pointerDown(screen.getByTestId('handle'), { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100, button: 0 });
    move(160, 150);
    vi.advanceTimersByTime(FRAME_MS);
    expect(current).not.toBe(doc);
    expect(lastDrag().cancel()).toBe(true);
    expect(current).toBe(doc);
    expect(commit).not.toHaveBeenCalledWith('cancel');
    expect(commit.mock.calls.map((c) => c[0])).toEqual(['pending']);
  });
});
