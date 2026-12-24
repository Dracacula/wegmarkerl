import { describe, expect, it } from 'vitest';
import {
  createHistoryStack,
  pushHistoryState,
  redoHistoryState,
  undoHistoryState,
} from './historyStack';

const canUndoHistory = (stack: { past: readonly unknown[] }) => stack.past.length > 0;
const canRedoHistory = (stack: { future: readonly unknown[] }) => stack.future.length > 0;

describe('historyStack pure undo/redo engine', () => {
  it('starts empty with undo and redo disabled', () => {
    const stack = createHistoryStack<string>();
    expect(canUndoHistory(stack)).toBe(false);
    expect(canRedoHistory(stack)).toBe(false);
  });

  it('pushes snapshots, undoes, and redoes cleanly', () => {
    let stack = createHistoryStack<number>(10);
    stack = pushHistoryState(stack, 1);
    stack = pushHistoryState(stack, 2);

    expect(canUndoHistory(stack)).toBe(true);
    expect(canRedoHistory(stack)).toBe(false);

    const undone = undoHistoryState(stack, 3);
    expect(undone?.value).toBe(2);
    expect(canRedoHistory(undone!.stack)).toBe(true);

    const redone = redoHistoryState(undone!.stack, 2);
    expect(redone?.value).toBe(3);
    expect(canRedoHistory(redone!.stack)).toBe(false);
  });

  it('clears redo future on new mutation and enforces max depth', () => {
    let stack = createHistoryStack<number>(3);
    stack = pushHistoryState(stack, 1);
    stack = pushHistoryState(stack, 2);
    stack = pushHistoryState(stack, 3);
    stack = pushHistoryState(stack, 4);

    expect(stack.past).toEqual([2, 3, 4]);

    const undone = undoHistoryState(stack, 5);
    const branched = pushHistoryState(undone!.stack, 4);
    expect(canRedoHistory(branched)).toBe(false);
  });

  it('defaults to the 40-step session cap', () => {
    let stack = createHistoryStack<number>();
    for (let i = 0; i < 45; i++) stack = pushHistoryState(stack, i);
    expect(stack.past).toHaveLength(40);
    expect(stack.past[0]).toBe(5);
  });
});
