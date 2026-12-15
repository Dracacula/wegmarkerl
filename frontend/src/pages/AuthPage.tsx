import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, KeyRound } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { AuthLayout, PasswordInput } from '@/components/layout/AuthLayout';
import {
  Alert,
  Button,
  buttonClass,
  FieldLabel,
  Input,
  InsetPanel,
  SegmentedControl,
  Skeleton,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { safeReturnUrl } from '@/lib/safeUrl';

export function AuthPage() {
  const { t } = useTranslation();
  const { status, loading, login, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnUrl = safeReturnUrl(searchParams.get('returnUrl'));
  const inviteMatch = /^\/invites?\/([^/?#]+)/.exec(returnUrl);
  const inviteToken = inviteMatch ? decodeURIComponent(inviteMatch[1]) : undefined;

  const isFirstSetup = status ? !status.hasUsers : false;
  const canRegister =
    isFirstSetup || Boolean(status?.allowLocalRegistration) || Boolean(inviteToken);
  const requestedMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register'>(requestedMode);
  const activeMode = isFirstSetup ? 'register' : canRegister ? mode : 'login';

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [showForgotHint, setShowForgotHint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading && !status) {
    return (
      <AuthLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthLayout>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (activeMode === 'register') {
        await register(
          email.trim(),
          displayName.trim() || email.split('@')[0],
          password,
          inviteToken,
          isFirstSetup ? setupToken.trim() : undefined
        );
      } else {
        await login(email.trim(), password);
      }
      navigate(returnUrl, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('app.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="mb-5">
        <h1 className="text-[28px] leading-[1.2] font-bold tracking-tight text-[var(--ink-primary)]">
          {isFirstSetup
            ? t('auth.setupTitle')
            : activeMode === 'register'
            ? t('auth.registerTitle')
            : t('auth.loginTitle')}
        </h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1.5">
          {isFirstSetup
            ? t('auth.setupSubtitle')
            : activeMode === 'register'
            ? t('auth.registerSubtitle')
            : t('auth.loginSubtitle')}
        </p>
      </div>

      {!isFirstSetup && canRegister && (
        <div className="mb-5">
          <SegmentedControl
            fullWidth
            value={activeMode}
            onValueChange={(next) => {
              setError(null);
              setShowForgotHint(false);
              setMode(next);
            }}
            ariaLabel={`${t('auth.signIn')} / ${t('auth.createAccount')}`}
            options={[
              { value: 'login', label: t('auth.signIn') },
              { value: 'register', label: t('auth.createAccount') },
            ]}
          />
        </div>
      )}

      {error && <Alert tone="danger" title={error} className="mb-4" />}

      <form onSubmit={handleSubmit} className="space-y-4">
        {isFirstSetup && (
          <div>
            <FieldLabel htmlFor="auth-setup-token">{t('auth.setupToken')}</FieldLabel>
            <Input
              id="auth-setup-token"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              aria-describedby="auth-setup-token-hint"
              value={setupToken}
              onChange={(e) => setSetupToken(e.target.value)}
            />
            <p id="auth-setup-token-hint" className="mt-1.5 text-xs text-[var(--ink-muted)]">
              {t('auth.setupTokenHint')}
            </p>
          </div>
        )}

        <div>
          <FieldLabel htmlFor="auth-email">{t('auth.email')}</FieldLabel>
          <Input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {activeMode === 'register' && (
          <div>
            <FieldLabel htmlFor="auth-name">{t('auth.displayName')}</FieldLabel>
            <Input
              id="auth-name"
              type="text"
              required
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
        )}

        <div>
          <FieldLabel htmlFor="auth-password">{t('auth.password')}</FieldLabel>
          <PasswordInput
            id="auth-password"
            required
            minLength={8}
            autoComplete={activeMode === 'register' ? 'new-password' : 'current-password'}
            aria-describedby={activeMode === 'register' ? 'auth-password-rule' : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {activeMode === 'register' && (
            <p id="auth-password-rule" className="mt-1.5 text-xs text-[var(--ink-muted)]">
              {t('auth.passwordRule')}
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          className="w-full justify-center mt-1"
        >
          {isFirstSetup
            ? t('auth.createAdmin')
            : activeMode === 'register'
            ? t('auth.createAccount')
            : t('auth.signIn')}
        </Button>
      </form>

      {status?.oidcEnabled && !isFirstSetup && (
        <div className="mt-5">
          <div className="relative mb-4 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[var(--border-subtle)]" />
            </div>
            <span className="relative px-2.5 text-xs text-[var(--ink-muted)] bg-[var(--surface)]">
              {t('auth.orContinueWith')}
            </span>
          </div>
          <a
            href={`/api/auth/oidc/login?returnUrl=${encodeURIComponent(returnUrl)}`}
            className={buttonClass('secondary', 'lg', 'w-full')}
          >
            <KeyRound className="h-4 w-4 text-[var(--route-primary)] shrink-0" />
            {t('auth.continueWithOidc', {
              provider: status.oidcDisplayName || t('auth.ssoDefault'),
            })}
          </a>
        </div>
      )}

      {!isFirstSetup && activeMode === 'login' && (
        <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            aria-expanded={showForgotHint}
            onClick={() => setShowForgotHint((prev) => !prev)}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-8 coarse:min-h-10 px-3 rounded-[var(--radius-control)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] atlas-interactive cursor-pointer"
          >
            <span>{t('auth.forgotPassword')}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showForgotHint ? 'rotate-180' : ''
              }`}
            />
          </button>
          {showForgotHint && (
            <InsetPanel className="mt-2 text-xs text-[var(--ink-secondary)] leading-relaxed">
              {t('auth.forgotPasswordHint')}
            </InsetPanel>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
