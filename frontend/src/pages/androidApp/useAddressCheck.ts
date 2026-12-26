import { useState } from 'react';
import { hostOf } from '@/lib/androidApp';
import { checkServer, typedHost, type FailedOutcome } from './serverCheck';
import { useLatestRun } from './useLatestRun';

export type AddressPhase =
  | { kind: 'idle' }
  | { kind: 'checking'; host: string }
  | { kind: 'error'; host: string; outcome: FailedOutcome | 'empty' }
  | { kind: 'found'; origin: string; host: string; version: string; encrypted: boolean };

export function useAddressCheck(initialAddress: string) {
  const [address, setAddress] = useState(initialAddress);
  const [phase, setPhase] = useState<AddressPhase>({ kind: 'idle' });
  const run = useLatestRun();

  const change = (next: string) => {
    run.cancel();
    setAddress(next);
    setPhase({ kind: 'idle' });
  };

  const check = async (text: string) => {
    const typed = text.trim();
    if (!typed) {
      setPhase({ kind: 'error', host: '', outcome: 'empty' });
      return;
    }
    const host = typedHost(typed);
    const isCurrent = run.start();
    setPhase({ kind: 'checking', host });
    const result = await checkServer(typed);
    if (!isCurrent()) return;
    if (result.outcome === 'found') {
      const { origin, version, encrypted } = result;
      setPhase({ kind: 'found', origin, host: hostOf(origin), version, encrypted });
    } else {
      setPhase({ kind: 'error', host, outcome: result.outcome });
    }
  };

  const useHttps = (host: string) => {
    const next = `https://${host}`;
    setAddress(next);
    void check(next);
  };

  return { address, phase, change, check, useHttps };
}
