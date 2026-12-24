import { describe, expect, it } from 'vitest';
import type { BookLeaf } from '../domain/bookSequence';
import { leafUses, leavesOf, poolId } from './leafUses';
import { spreadAt } from '../domain/bookSequence';

const sequence = ['cover', 'inside', 'c', 'd', 'e', 'f'].map((key) => ({ key, kind: key === 'cover' ? 'cover' : 'day' }) as BookLeaf);
const open = leavesOf(spreadAt(sequence, 3, 'spread'));
const ids = (wanted: Partial<Parameters<typeof leafUses>[0]>) => leafUses({ sequence, mode: 'spread', open, turn: null, fadeFrom: null, warmIndex: null, ...wanted }).map(poolId);

describe('leafUses', () => {
  it('holds only the open leaves at rest', () => {
    expect(ids({})).toEqual(open.map((leaf) => leaf.key));
  });

  it('adds the target and lifted copies of the open leaves while a leaf turns', () => {
    const turning = ids({ turn: { to: 5, board: false } });
    expect(turning).toEqual(expect.arrayContaining([...open.map((leaf) => `${leaf.key}|lifted`), 'f']));
    expect(new Set(turning).size).toBe(turning.length);
  });

  it('adds the cover and no copies while the board turns', () => {
    const turning = ids({ turn: { to: 0, board: true } });
    expect(turning).toContain('cover');
    expect(turning.filter((id) => id.endsWith('|lifted'))).toEqual([]);
  });

  it('warms both neighbours, and nothing for an index past the end', () => {
    expect(ids({ warmIndex: 3 }).length).toBeGreaterThan(open.length);
    expect(ids({ warmIndex: 99 })).toEqual(open.map((leaf) => leaf.key));
  });
});
