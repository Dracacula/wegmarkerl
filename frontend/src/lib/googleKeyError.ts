import { ApiError } from '@/lib/api';

const KEY_ERROR_CODES = ['invalidKey', 'serviceDisabled', 'rejected', 'unreachable'] as const;

type Translate = (key: string, opts?: Record<string, unknown>) => string;

/**
 * Text shown under the Google key field when Google refused the key on save;
 * null for every other error (those stay toasts).
 */
export function keyErrorMessage(error: unknown, t: Translate): string | null {
  if (!(error instanceof ApiError) || error.field !== 'googleApiKey') return null;
  const code = KEY_ERROR_CODES.find((c) => c === error.code);
  if (!code) return null;
  const key = `admin.googleKeyErrors.${code}`;
  return error.api ? t(key, { api: error.api }) : t(key);
}

/** Note shown after a save that went through although Google's quota was used up. */
export function keySaveWarning(saved: { googleKeyWarning?: string | null }, t: Translate): string | null {
  return saved.googleKeyWarning === 'quota' ? t('admin.googleKeyWarnings.quota') : null;
}
