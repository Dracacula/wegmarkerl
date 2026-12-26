import type { CopyOutcome, CopyTrip } from '@/lib/androidApp';

export type RowStatus = 'waiting' | 'copying' | 'done' | 'failed' | 'tooLarge' | 'refused';
export type RunEnd = 'finished' | 'stopped' | 'notReachable' | 'signedOut';

export interface CopyRow {
  id: string;
  title: string;
  status: RowStatus;
}

export const rowsFor = (trips: CopyTrip[]): CopyRow[] =>
  trips.map(({ id, title }) => ({ id, title, status: 'waiting' }));

/** What "Copy the rest" runs again: a too large trip would only fail the same way. */
export const isRemaining = (row: CopyRow) => row.status === 'failed' || row.status === 'refused';

export const queueRemaining = (rows: CopyRow[]): CopyRow[] =>
  rows.map((row) => (isRemaining(row) ? { ...row, status: 'waiting' } : row));

const ROW_AFTER = { copied: 'done', tooLarge: 'tooLarge', refused: 'refused' } as const;

/** Copies the waiting rows one after another, in list order. */
export async function runCopy(
  rows: CopyRow[],
  copy: (id: string) => Promise<CopyOutcome>,
  stopRequested: () => boolean,
  onRows: (rows: CopyRow[]) => void
): Promise<RunEnd> {
  let current = rows;
  const set = (id: string, status: RowStatus) => {
    current = current.map((row) => (row.id === id ? { ...row, status } : row));
    onRows(current);
  };
  const giveUp = (end: RunEnd) => {
    current = current.map((row) =>
      row.status === 'waiting' || row.status === 'copying' ? { ...row, status: 'failed' } : row
    );
    onRows(current);
    return end;
  };

  for (const { id, status } of rows) {
    if (status !== 'waiting') continue;
    if (stopRequested()) return giveUp('stopped');
    set(id, 'copying');
    const outcome = await copy(id);
    if (outcome === 'notReachable' || outcome === 'signedOut') return giveUp(outcome);
    set(id, ROW_AFTER[outcome]);
  }
  return 'finished';
}
