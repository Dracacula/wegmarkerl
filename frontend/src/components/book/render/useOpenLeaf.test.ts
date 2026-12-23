import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { BookLeaf } from '../domain/bookSequence';
import { useOpenLeaf } from './useOpenLeaf';

const leaves = (...ids: string[]): BookLeaf[] => [
  { key: 'cover', kind: 'cover', upcoming: false, number: null },
  ...ids.map((id) => ({ key: id, kind: 'custom', tripId: id[0], upcoming: false, number: null }) as BookLeaf),
];

function openAt(key: string, ...ids: string[]) {
  const hook = renderHook(({ sequence }) => useOpenLeaf(sequence, 0), { initialProps: { sequence: leaves(...ids) } });
  act(() => hook.result.current.setLeafKey(key));
  return (...next: string[]) => {
    const sequence = leaves(...next);
    hook.rerender({ sequence });
    return sequence[hook.result.current.index].key;
  };
}

describe('the open page while others change the chapter', () => {
  it('stays open when pages come, go or move in front of it', () => {
    const now = openAt('a2', 'a1', 'a2', 'a3');
    expect(now('a0', 'a1', 'a2', 'a3')).toBe('a2');
    expect(now('a2', 'a3')).toBe('a2');
    expect(now('a3', 'a1', 'a2')).toBe('a2');
  });

  it('gives way to the next page of its chapter when it is removed, and stays there', () => {
    const now = openAt('a2', 'a1', 'a2', 'a3', 'b1');
    expect(now('a1', 'a3', 'b1')).toBe('a3');
    expect(now('a1', 'a4', 'a3', 'b1')).toBe('a3');
  });

  it('goes back a page when the last one of the chapter is removed', () => {
    expect(openAt('a2', 'a1', 'a2', 'b1')('a1', 'b1')).toBe('a1');
  });

  it('starts over when the whole chapter is gone', () => {
    expect(openAt('a2', 'a1', 'a2', 'b1')('b1')).toBe('cover');
  });
});
