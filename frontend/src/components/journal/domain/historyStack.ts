import { BOOK_PHYSICS_CONFIG } from '../config/bookPhysicsConfig';

export interface HistoryStack<T> {
  readonly past: readonly T[];
  readonly future: readonly T[];
  readonly maxDepth: number;
}

export function createHistoryStack<T>(
  maxDepth: number = BOOK_PHYSICS_CONFIG.historyMaxDepth
): HistoryStack<T> {
  return {
    past: [],
    future: [],
    maxDepth: Math.max(1, maxDepth),
  };
}

export function canUndoHistory<T>(stack: HistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedoHistory<T>(stack: HistoryStack<T>): boolean {
  return stack.future.length > 0;
}

export function pushHistoryState<T>(
  stack: HistoryStack<T>,
  previousState: T
): HistoryStack<T> {
  const nextPast = [...stack.past, previousState];
  const trimmedPast =
    nextPast.length > stack.maxDepth
      ? nextPast.slice(nextPast.length - stack.maxDepth)
      : nextPast;
  return {
    ...stack,
    past: trimmedPast,
    future: [],
  };
}

export function undoHistoryState<T>(
  stack: HistoryStack<T>,
  currentState: T
): { readonly value: T; readonly stack: HistoryStack<T> } | null {
  if (stack.past.length === 0) return null;
  const value = stack.past[stack.past.length - 1];
  return {
    value,
    stack: {
      ...stack,
      past: stack.past.slice(0, -1),
      future: [currentState, ...stack.future],
    },
  };
}

export function redoHistoryState<T>(
  stack: HistoryStack<T>,
  currentState: T
): { readonly value: T; readonly stack: HistoryStack<T> } | null {
  if (stack.future.length === 0) return null;
  const value = stack.future[0];
  return {
    value,
    stack: {
      ...stack,
      past: [...stack.past, currentState],
      future: stack.future.slice(1),
    },
  };
}
