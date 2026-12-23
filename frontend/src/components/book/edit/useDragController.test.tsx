import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../pointerEvent.testutil';
import { fireEvent, render, screen } from '@testing-library/react';
import { PAGE_H, PAGE_W } from '../config/stage';
import { HOLD_EDGE_PX, HOLD_TURN_MS } from '../config/motion';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterTypes';
import { resolveDrop } from '../domain/reparent';
import { GuideStore } from './guideStore';
import { useDragController, type DragControllerOptions, type DropResult, type TrayDrop } from './useDragController';

const el = { id: 'e1', type: 'quote', text: 'q', x: 10, y: 10, w: 30, h: 20, rotation: 0, zIndex: 1 } as JournalElement;
const pageDoc = (id: string, elements: JournalElement[]) => ({ id, kind: 'custom', arrangedBy: 'auto', elements }) as JournalPageDocV2;
const doc = { version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages: [pageDoc('L', [el]), pageDoc('R', [])] } as unknown as JournalDocumentV2;
const TRIP = 't1';
const FRAME_MS = 20;

function Harness({ opts }: { opts: DragControllerOptions }) {
  const { cancel, ...handlers } = useDragController(opts);
  (globalThis as { __drag?: { cancel: typeof cancel } }).__drag = { cancel };
  return (
    <section data-testid="book" data-book-root="" {...handlers}>
      <div data-testid="book-frame" data-book-frame="">
        {['L', 'R'].map((id) => (
          <div key={id} data-testid="book-page" data-book-page="" data-mode="design" data-trip-id={TRIP} data-page-id={id}>
            {id === 'L' && <div data-element-id="e1" data-testid="el" />}
            {id === 'L' && <span data-handle="se" data-testid="handle" />}
          </div>
        ))}
      </div>
      <div data-tray-trip={TRIP}>
        <button type="button" data-testid="tray-note" data-tray-item="note" data-tray-label="Note" />
        <button type="button" data-testid="tray-disabled" aria-disabled="true" />
      </div>
      <button type="button" data-testid="flags" data-yields-to-items="true" />
    </section>
  );
}

const lastDrag = () => (globalThis as unknown as { __drag: { cancel(): boolean } }).__drag;

const probe = { id: 'probe', type: 'note', text: '', fontScale: 1, x: 0, y: 0, w: 30, h: 20, rotation: 0, zIndex: 1 } as JournalElement;

function setup(overrides: Partial<DragControllerOptions> = {}) {
  const onTrayDrop = vi.fn<(d: TrayDrop) => void>();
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
    guides: new GuideStore(),
    tray: { probe: () => probe, onDrop: onTrayDrop },
    ...overrides,
  };
  render(<Harness opts={opts} />);
  return { onCommit, select, onHoldEdge, onTrayDrop, opts };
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

  it('keeps others’ changes away from the start of a drag until its own change is written', async () => {
    const order: string[] = [];
    const letIn = vi.fn(() => order.push('news'));
    const holdNews = vi.fn(() => letIn);
    setup({ holdNews, onCommit: () => order.push('mine') });
    down();
    move(101, 100);
    expect(holdNews).not.toHaveBeenCalled();
    move(130, 120);
    move(160, 140);
    expect(holdNews).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(letIn).not.toHaveBeenCalled();
    up(160, 140);
    await Promise.resolve();
    expect(order).toEqual(['mine', 'news']);
  });

  it('lets others’ changes in again after a cancelled drag', async () => {
    const letIn = vi.fn();
    setup({ holdNews: () => letIn });
    down();
    move(130, 120);
    lastDrag().cancel();
    await Promise.resolve();
    expect(letIn).toHaveBeenCalledOnce();
  });

  describe('a press on the chapter flags', () => {
    const under = (...ids: string[]) => {
      document.elementsFromPoint = () => ids.map((id) => screen.getByTestId(id));
    };
    const press = () => {
      fireEvent.pointerDown(screen.getByTestId('flags'), { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100, button: 0 });
      up(100, 100);
    };
    afterEach(() => {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    });

    it('selects the item that lies under them', () => {
      const { select } = setup({ selected: null });
      under('flags', 'el');
      press();
      expect(select).toHaveBeenCalledExactlyOnceWith({ tripId: TRIP, pageId: 'L', elementId: 'e1' });
    });

    it('stays with the flags over empty paper', () => {
      const { select } = setup({ selected: null });
      under('flags');
      press();
      expect(select).not.toHaveBeenCalled();
    });
  });

  it('touch: a lostpointercapture from the child the finger landed on does not cancel the drag', () => {
    const { onCommit } = setup();
    const t = { pointerId: 1, pointerType: 'touch' };
    fireEvent.pointerDown(screen.getByTestId('el'), { ...t, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: 130, clientY: 120 });
    fireEvent.lostPointerCapture(screen.getByTestId('el'), t);
    fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: 180, clientY: 140 });
    expect(screen.getByTestId('carried-clone')).toBeInTheDocument();
    fireEvent.pointerUp(screen.getByTestId('book'), { ...t, clientX: 180, clientY: 140 });
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0][0].box.x).not.toBe(el.x);
  });

  it('a finger swipe over an unselected element selects nothing and moves nothing; a tap selects it', () => {
    const { onCommit, select, opts } = setup({ selected: null });
    const t = { pointerId: 1, pointerType: 'touch' };
    const press = (x: number, y: number) => {
      fireEvent.pointerDown(screen.getByTestId('el'), { ...t, clientX: 100, clientY: 100, button: 0 });
      fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: x, clientY: y });
      fireEvent.pointerUp(screen.getByTestId('book'), { ...t, clientX: x, clientY: y });
    };
    press(40, 102);
    press(102, 160);
    expect(select).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(opts.update).not.toHaveBeenCalled();
    press(102, 101);
    expect(select).toHaveBeenCalledExactlyOnceWith({ tripId: TRIP, pageId: 'L', elementId: 'e1' });
  });

  it('a finger swipe over another element lets go of the selected one', () => {
    const { select } = setup({ selected: { tripId: TRIP, pageId: 'L', elementId: 'other' } });
    const t = { pointerId: 1, pointerType: 'touch' };
    fireEvent.pointerDown(screen.getByTestId('el'), { ...t, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: 40, clientY: 102 });
    fireEvent.pointerUp(screen.getByTestId('book'), { ...t, clientX: 40, clientY: 102 });
    expect(select).toHaveBeenCalledExactlyOnceWith(null);
  });

  it.each(['mouse', 'pen'] as const)('%s: moving during the press on an unselected element only selects it', (pointerType) => {
    const { onCommit, select, opts } = setup({ selected: null });
    const t = { pointerId: 1, pointerType };
    fireEvent.pointerDown(screen.getByTestId('el'), { ...t, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: 160, clientY: 102 });
    vi.advanceTimersByTime(FRAME_MS);
    expect(screen.queryByTestId('carried-clone')).toBeNull();
    fireEvent.pointerUp(screen.getByTestId('book'), { ...t, clientX: 160, clientY: 102 });
    expect(select).toHaveBeenCalledExactlyOnceWith({ tripId: TRIP, pageId: 'L', elementId: 'e1' });
    expect(onCommit).not.toHaveBeenCalled();
    expect(opts.update).not.toHaveBeenCalled();
    expect(opts.commit).not.toHaveBeenCalled();
  });

  it('a second finger on an unselected element does not pinch it', () => {
    const { opts } = setup({ selected: null });
    const el = screen.getByTestId('el');
    fireEvent.pointerDown(el, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerDown(el, { pointerId: 2, pointerType: 'touch', clientX: 160, clientY: 100, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { pointerId: 2, pointerType: 'touch', clientX: 220, clientY: 100 });
    expect(opts.commit).not.toHaveBeenCalled();
  });

  it('a leftover text selection is cleared when a handle edit starts', () => {
    setup();
    const removeAllRanges = vi.fn();
    vi.spyOn(window, 'getSelection').mockReturnValue({ removeAllRanges } as unknown as Selection);
    fireEvent.pointerDown(screen.getByTestId('handle'), { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100, button: 0 });
    move(160, 150);
    expect(removeAllRanges).toHaveBeenCalled();
  });

  it('a press on empty paper while an element is selected deselects it', () => {
    const { select } = setup();
    const t = { pointerId: 1, pointerType: 'mouse' };
    const paper = screen.getAllByTestId('book-page')[1];
    fireEvent.pointerDown(paper, { ...t, clientX: PAGE_W + 50, clientY: 50, button: 0 });
    fireEvent.pointerMove(screen.getByTestId('book'), { ...t, clientX: PAGE_W + 120, clientY: 52 });
    fireEvent.pointerUp(screen.getByTestId('book'), { ...t, clientX: PAGE_W + 120, clientY: 52 });
    expect(select).toHaveBeenCalledWith(null);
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

  it('a gutter drop is owned by the page under the box centre, not the pointer, and lands in bounds', () => {
    const { onCommit } = setup();
    down(5, 5);
    move(100, 60);
    move(PAGE_W - 10, 60);
    up(PAGE_W - 10, 60);
    const result = onCommit.mock.calls[0][0];
    expect(result).toMatchObject({ elementId: 'e1', fromPageId: 'L', toPageId: 'R' });
    expect(result.box.x).toBeGreaterThanOrEqual(0);
    expect(result.box.x + result.box.w).toBeLessThanOrEqual(100);
    const moved = resolveDrop(doc, { elementId: 'e1', fromPageId: 'L', originBox: result.originBox }, { pageId: 'R', box: result.box });
    expect(moved.pages[1].elements.map((e) => e.id)).toEqual(['e1']);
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

  describe('a tray item as the drag source', () => {
    const downTray = (id = 'tray-note', x = 100, y = 600) => fireEvent.pointerDown(screen.getByTestId(id), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, button: 0 });

    it('a press under 3 px carries nothing and reports nothing', () => {
      const { onTrayDrop } = setup();
      downTray();
      move(102, 600);
      up(102, 600);
      expect(screen.queryByTestId('carried-clone')).toBeNull();
      expect(onTrayDrop).not.toHaveBeenCalled();
    });

    it('carries a card from 3 px and a drop on a page reports that page and a box of the item size', () => {
      const { onTrayDrop, onCommit } = setup();
      downTray();
      move(103, 600);
      expect(screen.getByTestId('carried-clone')).toHaveTextContent('Note');
      move(PAGE_W + 200, 300);
      up(PAGE_W + 200, 300);
      expect(onTrayDrop).toHaveBeenCalledOnce();
      const drop = onTrayDrop.mock.calls[0][0];
      expect(drop).toMatchObject({ tripId: TRIP, type: 'note', toPageId: 'R' });
      expect(drop.box.w).toBe(probe.w);
      expect(drop.box.h).toBe(probe.h);
      expect(onCommit).not.toHaveBeenCalled();
      expect(screen.queryByTestId('carried-clone')).toBeNull();
    });

    it('a drop outside every page changes nothing', () => {
      const { onTrayDrop, onCommit } = setup();
      downTray();
      move(130, 560);
      move(PAGE_W * 2 + 300, 200);
      up(PAGE_W * 2 + 300, 200);
      expect(onTrayDrop).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
      expect(screen.queryByTestId('carried-clone')).toBeNull();
    });

    it('holding at the outer edge turns the page while the card stays carried, and Escape drops it for nothing', () => {
      const { onHoldEdge, onTrayDrop } = setup();
      downTray();
      move(130, 560);
      move(PAGE_W * 2 - HOLD_EDGE_PX + 4, 300);
      vi.advanceTimersByTime(FRAME_MS);
      vi.advanceTimersByTime(HOLD_TURN_MS);
      expect(onHoldEdge).toHaveBeenCalledWith('next');
      expect(screen.getByTestId('carried-clone')).toBeInTheDocument();
      expect(lastDrag().cancel()).toBe(true);
      expect(screen.queryByTestId('carried-clone')).toBeNull();
      up(PAGE_W * 2 - HOLD_EDGE_PX + 4, 300);
      expect(onTrayDrop).not.toHaveBeenCalled();
    });

    it('an item that cannot be added is never picked up', () => {
      const { onTrayDrop } = setup();
      downTray('tray-disabled');
      move(130, 560);
      expect(screen.queryByTestId('carried-clone')).toBeNull();
      up(130, 560);
      expect(onTrayDrop).not.toHaveBeenCalled();
    });

    it('no source from the host means the item is not draggable', () => {
      setup({ tray: undefined });
      downTray();
      move(130, 560);
      expect(screen.queryByTestId('carried-clone')).toBeNull();
    });
  });
});
