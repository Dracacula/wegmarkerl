import { ApiError } from './api';
import i18n from '@/i18n';

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return i18n.t('app.errorGeneric');
}

export function makeToastError(
  pushToast: (toast: { title: string; tone?: 'default' | 'danger' }) => void
) {
  return (err: unknown) => {
    pushToast({ title: errorMessage(err), tone: 'danger' });
  };
}

export function formatExpiry(iso: string, includeTime = false): string {
  try {
    return new Intl.DateTimeFormat(i18n.language || 'en', {
      dateStyle: 'medium',
      ...(includeTime ? { timeStyle: 'short' } : {}),
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
