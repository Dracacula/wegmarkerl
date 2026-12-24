import { androidApp, type ServerCheck } from '@/lib/androidApp';

export type CheckedServer =
  | { outcome: 'found'; origin: string; version: string; encrypted: boolean }
  | { outcome: FailedOutcome };

export type FailedOutcome = Exclude<ServerCheck['outcome'], 'found'>;

export const CHECK_ERROR_KEYS: Record<FailedOutcome | 'empty', string> = {
  empty: 'androidApp.connect.errorEmpty',
  invalidAddress: 'androidApp.connect.errorInvalid',
  notEncrypted: 'androidApp.connect.errorHttpPublic',
  notReachable: 'androidApp.connect.errorUnreachable',
  certificateNotTrusted: 'androidApp.connect.errorCertificate',
  notWegmarkerl: 'androidApp.connect.errorNotWegmarkerl',
};

/** The host as the person typed it, without scheme and path. */
export function typedHost(address: string): string {
  return address.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
}

export async function checkServer(address: string): Promise<CheckedServer> {
  try {
    const { outcome, origin, version, encrypted } = await androidApp.checkServer(address);
    if (outcome !== 'found') return { outcome };
    return origin ? { outcome, origin, version: version ?? '', encrypted } : { outcome: 'notWegmarkerl' };
  } catch (error) {
    console.error(error);
    return { outcome: 'notReachable' };
  }
}
