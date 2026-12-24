import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { DOUBLE_PRESS_MS } from '../config/design';
import { useTrayRoom } from './useTrayRoom';

const setup = (height: number) => renderHook(({ h }) => useTrayRoom(h), { initialProps: { h: height } });
const tap = (onPress: (e: { pointerId: number }) => void, pointerId = 1) => {
  act(() => onPress({ pointerId }));
  lift(pointerId);
};
const lift = (pointerId = 1, type = 'pointerup') => act(() => void window.dispatchEvent(Object.assign(new Event(type), { pointerId })));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('useTrayRoom', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('follows the tray at once when nothing on the book was pressed', () => {
    const { result, rerender } = setup(150);
    rerender({ h: 210 });
    expect(result.current.room).toBe(210);
  });

  it('keeps the book still after a press until a second press can no longer make a double press', () => {
    const { result, rerender } = setup(150);
    tap(result.current.onPress);
    rerender({ h: 210 });
    expect(result.current.room).toBe(150);
    wait(DOUBLE_PRESS_MS - 1);
    expect(result.current.room).toBe(150);
    wait(1);
    expect(result.current.room).toBe(210);
  });

  it('starts the wait again on the second press', () => {
    const { result, rerender } = setup(150);
    tap(result.current.onPress);
    rerender({ h: 210 });
    wait(DOUBLE_PRESS_MS - 100);
    tap(result.current.onPress);
    wait(200);
    expect(result.current.room).toBe(150);
    wait(DOUBLE_PRESS_MS);
    expect(result.current.room).toBe(210);
  });

  it('never holds a tray that comes or goes', () => {
    const { result, rerender } = setup(0);
    tap(result.current.onPress);
    rerender({ h: 150 });
    expect(result.current.room).toBe(150);
    tap(result.current.onPress);
    rerender({ h: 0 });
    expect(result.current.room).toBe(0);
  });

  it.each(['pointerup', 'pointercancel'])('keeps the book still as long as a pointer is down, until its %s', (type) => {
    const { result, rerender } = setup(150);
    act(() => result.current.onPress({ pointerId: 1 }));
    rerender({ h: 210 });
    wait(DOUBLE_PRESS_MS * 4);
    expect(result.current.room).toBe(150);
    lift(1, type);
    wait(0);
    expect(result.current.room).toBe(210);
  });

  it('waits for the last finger of a pinch', () => {
    const { result, rerender } = setup(150);
    act(() => result.current.onPress({ pointerId: 1 }));
    act(() => result.current.onPress({ pointerId: 2 }));
    rerender({ h: 210 });
    wait(DOUBLE_PRESS_MS * 2);
    lift(1);
    wait(0);
    expect(result.current.room).toBe(150);
    lift(2);
    wait(0);
    expect(result.current.room).toBe(210);
  });
});
