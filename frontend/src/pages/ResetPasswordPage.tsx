import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { AuthLayout, PasswordInput } from '@/components/layout/AuthLayout';
import {
  Alert,
  Button,
  buttonClass,
  FieldLabel,
} from '@/components/ui';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token: paramToken } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const token = paramToken || searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmError =
    (confirmPassword.length > 0 || triedSubmit) && newPassword !== confirmPassword
      ? t('auth.passwordMismatch')
      : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setTriedSubmit(true);
    setError(null);
    if (newPassword !== confirmPassword) {
      return;
    }
    setBusy(true);
    try {
      await api.auth.resetPassword({ token, newPassword });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('app.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout brandTo="/login">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-[var(--radius-control)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center shrink-0">
            <KeyRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              {t('auth.resetTitle')}
            </h1>
            <p className="text-sm text-[var(--ink-muted)] mt-0.5">
              {t('auth.resetSubtitle')}
            </p>
          </div>
        </div>

        {error && <Alert tone="danger" title={error} />}

        {done ? (
          <div className="space-y-4">
            <Alert tone="info" title={t('auth.resetSuccess')} />
            <Link
              to="/login"
              className={buttonClass('primary', 'lg', 'w-full')}
            >
              {t('auth.signIn')}
            </Link>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            <Alert tone="danger" title={t('auth.resetMissingToken')} />
            <Link
              to="/login"
              className={buttonClass('secondary', 'lg', 'w-full')}
            >
              {t('auth.signIn')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="reset-password">{t('auth.newPassword')}</FieldLabel>
              <PasswordInput
                id="reset-password"
                required
                minLength={8}
                autoComplete="new-password"
                aria-describedby="reset-password-rule"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p id="reset-password-rule" className="mt-1.5 text-xs text-[var(--ink-muted)]">
                {t('auth.passwordRule')}
              </p>
            </div>

            <div>
              <FieldLabel htmlFor="reset-confirm-password">
                {t('auth.confirmPassword')}
              </FieldLabel>
              <PasswordInput
                id="reset-confirm-password"
                required
                minLength={8}
                autoComplete="new-password"
                invalid={Boolean(confirmError)}
                errorMessage={confirmError}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={busy}
              className="w-full justify-center"
            >
              {t('auth.resetSubmit')}
            </Button>

            <div className="text-center pt-1">
              <Link
                to="/login"
                className="inline-flex items-center justify-center min-h-10 sm:min-h-8 coarse:min-h-10 px-3 rounded-[var(--radius-control)] text-xs font-medium text-[var(--route-ink)] atlas-interactive"
              >
                {t('auth.switchToLogin')}
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
