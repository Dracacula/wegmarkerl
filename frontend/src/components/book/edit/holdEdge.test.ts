import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_EDGE_PX, HOLD_TURN_MS } from '../config/motion';
import { createHoldEdge, edgeZone } from './holdEdge';

const bounds = { left: 100, right: 900, top: 50, bottom: 700 };

describe('edgeZone', () => {
  it('names the outer edge the pointer is within HOLD_EDGE_PX of', () => {
    expect(edgeZone(100 + HOLD_EDGE_PX, 300, bounds)).toBe('prev');
    expect(edgeZone(900 - HOLD_EDGE_PX, 300, bounds)).toBe('next');
    expect(edgeZone(100 + HOLD_EDGE_PX + 1, 300, bounds)).toBeNull();
    expect(edgeZone(120, 10, bounds)).toBeNull();
  });
});

describe('createHoldEdge', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires once after HOLD_TURN_MS inside the zone', () => {
    const fire = vi.fn();
    const hold = createHoldEdge(fire);
    hold.update(890, 300, bounds);
    vi.advanceTimersByTime(HOLD_TURN_MS - 1);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledWith('next');
    hold.update(892, 300, bounds);
    vi.advanceTimersByTime(HOLD_TURN_MS * 2);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('resets when the pointer leaves the zone, and can fire again after re-entering', () => {
    const fire = vi.fn();
    const hold = createHoldEdge(fire);
    hold.update(890, 300, bounds);
    vi.advanceTimersByTime(HOLD_TURN_MS - 10);
    hold.update(500, 300, bounds);
    expect(hold.pending()).toBe(false);
    vi.advanceTimersByTime(HOLD_TURN_MS);
    expect(fire).not.toHaveBeenCalled();
    hold.update(110, 300, bounds);
    vi.advanceTimersByTime(HOLD_TURN_MS);
    expect(fire).toHaveBeenCalledWith('prev');
  });

  it('clear stops a pending hold', () => {
    const fire = vi.fn();
    const hold = createHoldEdge(fire);
    hold.update(890, 300, bounds);
    expect(hold.pending()).toBe(true);
    hold.clear();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(HOLD_TURN_MS);
    expect(fire).not.toHaveBeenCalled();
  });

  it('clears when there are no pages to measure', () => {
    const hold = createHoldEdge(vi.fn());
    hold.update(890, 300, bounds);
    hold.update(890, 300, null);
    expect(vi.getTimerCount()).toBe(0);
  });
});
