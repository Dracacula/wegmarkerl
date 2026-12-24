import { androidApp, type ServerCheck } from '@/lib/androidApp';

export type FailedOutcome = Exclude<ServerCheck['outcome'], 'found'>;

export const CHECK_ERROR_KEYS: Record<FailedOutcome, string> = {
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

export async function checkServer(address: string): Promise<ServerCheck> {
  try {
    return await androidApp.checkServer(address);
  } catch (error) {
    console.error(error);
    return { outcome: 'notReachable', origin: null, version: null, encrypted: false };
  }
}
