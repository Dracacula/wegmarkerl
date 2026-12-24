import { useEffect, useRef, useState } from 'react';
import { androidApp, type CopyTrip } from '@/lib/androidApp';
import { queueRemaining, rowsFor, runCopy, type CopyRow, type RunEnd } from './copyRun';

const copyTrip = (id: string) =>
  androidApp.copyTrip(id).catch((error: unknown) => {
    console.error(error);
    return 'refused' as const;
  });

export function useCopyRun() {
  const [rows, setRows] = useState<CopyRow[]>([]);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [end, setEnd] = useState<RunEnd | null>(null);
  const stop = useRef(false);

  useEffect(
    () => () => {
      stop.current = true;
    },
    []
  );

  const run = async (queue: CopyRow[]) => {
    stop.current = false;
    setStopping(false);
    setEnd(null);
    setRows(queue);
    setRunning(true);
    const result = await runCopy(queue, copyTrip, () => stop.current, setRows);
    setEnd(result);
    setRunning(false);
  };

  return {
    rows,
    running,
    stopping,
    end,
    start: (trips: CopyTrip[]) => run(rowsFor(trips)),
    continueRest: () => run(queueRemaining(rows)),
    stop: () => {
      stop.current = true;
      setStopping(true);
    },
  };
}
