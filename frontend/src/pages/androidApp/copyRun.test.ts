import { describe, expect, it, vi } from 'vitest';
import type { CopyOutcome } from '@/lib/androidApp';
import { queueRemaining, rowsFor, runCopy, type CopyRow } from './copyRun';

const ROWS = rowsFor(
  ['a', 'b', 'c'].map((id) => ({ id, title: id.toUpperCase(), startDate: null, endDate: null, copied: false }))
);

async function run(outcomes: CopyOutcome[], rows: CopyRow[] = ROWS, stopAfter = Infinity) {
  let last = rows;
  const copy = vi.fn(async () => outcomes[copy.mock.calls.length - 1]);
  const end = await runCopy(
    rows,
    copy,
    () => copy.mock.calls.length >= stopAfter,
    (next) => {
      last = next;
    }
  );
  return { end, rows: last, statuses: last.map((row) => row.status), copy };
}

describe('runCopy', () => {
  it('goes on after a trip the server cannot take', async () => {
    const result = await run(['tooLarge', 'refused', 'copied']);
    expect(result.end).toBe('finished');
    expect(result.statuses).toEqual(['tooLarge', 'refused', 'done']);
  });

  it.each(['notReachable', 'signedOut'] as const)('ends at once on %s', async (outcome) => {
    const result = await run(['copied', outcome]);
    expect(result.end).toBe(outcome);
    expect(result.statuses).toEqual(['done', 'failed', 'failed']);
    expect(result.copy).toHaveBeenCalledTimes(2);
  });

  it('finishes the trip in flight after Stop and leaves the rest', async () => {
    const result = await run(['copied'], ROWS, 1);
    expect(result.end).toBe('stopped');
    expect(result.statuses).toEqual(['done', 'failed', 'failed']);
  });

  it('copies only the rest on a second run, not the copied or too large ones', async () => {
    const first = await run(['tooLarge', 'refused', 'notReachable']);
    const second = await run(['copied', 'copied'], queueRemaining(first.rows));
    expect(second.copy.mock.calls).toEqual([['b'], ['c']]);
    expect(second.statuses).toEqual(['tooLarge', 'done', 'done']);
  });
});
