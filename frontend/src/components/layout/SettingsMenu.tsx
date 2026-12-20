import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Eye, EyeOff, KeyRound, LogOut, Settings, Shield } from 'lucide-react';
import {
  Alert,
  Button,
  Dialog,
  FieldLabel,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuLink,
  MenuSeparator,
  SegmentedControl,
  useToast,
  type InputProps,
} from '@/components/ui';
import { useTheme, type Theme } from '@/theme/ThemeProvider';
import { useAuth } from '@/app/AuthContext';
import { getAppLocale } from '@/i18n';
import { usePwaInstall } from '@/lib/pwaInstall';
import { checkForPwaUpdate, type PwaCheckResult } from '@/lib/pwaUpdate';
import { api, ApiError } from '@/lib/api';
import { getInitials } from '@/lib/formatters';
import { usePublicConfigOptional, useTemperatureUnit } from '@/lib/weather';
import type { Locale, TemperatureUnit } from '@/lib/types';

export interface SettingsMenuProps {
  showLogout?: boolean;
  hideAdminLink?: boolean;
  /** Replaces the icon button; the menu opens from it. */
  trigger?: ReactNode;
}

function DialogPasswordInput({
  className = '',
  ...props
}: Omit<InputProps, 'type' | 'placeholder'>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`pe-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
        aria-pressed={visible}
        className="absolute top-0.5 end-0.5 h-10 w-10 sm:h-9 sm:w-9 coarse:h-10 coarse:w-10 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] atlas-interactive cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function SettingsMenu({
  showLogout = true,
  hideAdminLink = false,
  trigger,
}: SettingsMenuProps) {
  const { t } = useTranslation();
  const { user, logout, updateLocale } = useAuth();
  const { theme, setTheme } = useTheme();
  const { canInstall, install } = usePwaInstall();
  const { pushToast } = useToast();
  const publicConfig = usePublicConfigOptional();
  const [tempUnit, setTempUnit] = useTemperatureUnit(
    publicConfig?.defaultTemperatureUnit ?? 'c'
  );
  const [open, setOpen] = useState(false);
  const [updateCheckState, setUpdateCheckState] = useState<'idle' | 'checking' | PwaCheckResult>(
    'idle'
  );
  const updateResetTimerRef = useRef<number | null>(null);

  const clearUpdateResetTimer = () => {
    if (updateResetTimerRef.current !== null) {
      window.clearTimeout(updateResetTimerRef.current);
      updateResetTimerRef.current = null;
    }
  };

  useEffect(() => clearUpdateResetTimer, []);

  const handleMenuOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      clearUpdateResetTimer();
      setUpdateCheckState('idle');
    }
  };

  const handleCheckUpdate = async () => {
    if (updateCheckState === 'checking') return;
    clearUpdateResetTimer();
    setUpdateCheckState('checking');
    const startedAt = Date.now();
    const result = await checkForPwaUpdate();
    const elapsed = Date.now() - startedAt;
    if (elapsed < 450) {
      await new Promise((resolve) => window.setTimeout(resolve, 450 - elapsed));
    }
    setUpdateCheckState(result);
    if (result === 'update-found') {
      // Close menu shortly so the bottom update banner is immediately visible on mobile.
      updateResetTimerRef.current = window.setTimeout(() => {
        setOpen(false);
        setUpdateCheckState('idle');
      }, 900);
    } else {
      updateResetTimerRef.current = window.setTimeout(() => {
        setUpdateCheckState('idle');
      }, 2400);
    }
  };

  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSubmitted, setPwSubmitted] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const locale = getAppLocale();
  const confirmError =
    (confirmPassword.length > 0 || pwSubmitted) && newPassword !== confirmPassword
      ? t('auth.passwordMismatch')
      : undefined;

  const handleOpenChangePassword = () => {
    setPwError(null);
    setPwSubmitted(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwOpen(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSubmitted(true);
    setPwError(null);
    if (newPassword !== confirmPassword) {
      return;
    }
    setPwBusy(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setPwOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSubmitted(false);
      pushToast({ title: t('auth.passwordChanged') });
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : t('app.errorGeneric'));
    } finally {
      setPwBusy(false);
    }
  };

  const showAdminLink = !hideAdminLink && user?.role === 'Admin';
  const showSignOut = showLogout && Boolean(user);
  const hasActions = canInstall || Boolean(user) || showAdminLink || showSignOut;

  return (
    <>
      <Menu
        open={open}
        onOpenChange={handleMenuOpenChange}
        align="end"
        className="w-[264px]"
        trigger={
          trigger ?? (
            <IconButton
              variant="ghost"
              aria-label={t('app.settings')}
              title={t('app.settings')}
            >
              <Settings className="h-4 w-4" />
            </IconButton>
          )
        }
      >
        {user && (
          <>
            <div className="px-2.5 py-2 flex items-center gap-2.5 min-w-0">
              <span className="h-8 w-8 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                {getInitials(user.displayName)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                  {user.displayName}
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {user.email}
                </div>
              </div>
            </div>
            <MenuSeparator />
          </>
        )}

        <div className="px-2 py-1.5 space-y-2.5">
          <div>
            <SegmentedControl<Theme>
              fullWidth
              value={theme}
              onValueChange={(next) => setTheme(next)}
              ariaLabel={`${t('app.themeLight')} / ${t('app.themeDark')} / ${t('app.themeSystem')}`}
              options={[
                { value: 'light', label: t('app.themeLight') },
                { value: 'dark', label: t('app.themeDark') },
                { value: 'system', label: t('app.themeSystem') },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--ink-secondary)] ps-0.5">
              {t('app.switchLanguage')}
            </span>
            <SegmentedControl<Locale>
              value={locale}
              onValueChange={(next) => {
                void updateLocale(next);
              }}
              ariaLabel={t('app.switchLanguage')}
              options={[
                { value: 'de', label: 'DE', ariaLabel: 'Deutsch' },
                { value: 'en', label: 'EN', ariaLabel: 'English' },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--ink-secondary)] ps-0.5">
              {t('weather.temperatureUnit')}
            </span>
            <SegmentedControl<TemperatureUnit>
              value={tempUnit}
              onValueChange={setTempUnit}
              ariaLabel={t('weather.temperatureUnit')}
              options={[
                { value: 'c', label: '°C', ariaLabel: t('weather.unitCelsius') },
                { value: 'f', label: '°F', ariaLabel: t('weather.unitFahrenheit') },
              ]}
            />
          </div>
        </div>

        {hasActions && <MenuSeparator />}

        {canInstall && (
          <MenuItem
            tone="primary"
            onSelect={() => {
              void install();
            }}
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>{t('app.installApp')}</span>
          </MenuItem>
        )}

        {user && (
          <MenuItem onSelect={handleOpenChangePassword}>
            <KeyRound className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
            <span>{t('auth.changePassword')}</span>
          </MenuItem>
        )}

        {showAdminLink && (
          <MenuLink to="/admin">
            <Shield className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
            <span>{t('app.adminSettings')}</span>
          </MenuLink>
        )}

        {showSignOut && (
          <>
            <MenuSeparator />
            <MenuItem
              tone="danger"
              onSelect={() => {
                void logout();
              }}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>{t('app.signOut')}</span>
            </MenuItem>
          </>
        )}

        <MenuSeparator />
        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={updateCheckState === 'checking'}
          title={t('app.checkForUpdates')}
          aria-live="polite"
          className={`w-full text-start px-2.5 py-1.5 coarse:py-2.5 rounded-[var(--radius-control)] text-[11px] tabular-nums atlas-interactive cursor-pointer disabled:cursor-default transition-colors ${
            updateCheckState === 'update-found'
              ? 'text-[var(--route-ink)] font-medium'
              : updateCheckState === 'up-to-date'
              ? 'text-[var(--ink-secondary)]'
              : 'text-[var(--ink-muted)]'
          }`}
          data-testid="app-version"
        >
          {updateCheckState === 'checking' ? (
            <span className="atlas-text-shimmer font-medium">{t('app.checkingUpdate')}</span>
          ) : updateCheckState === 'update-found' ? (
            t('app.updateAvailable')
          ) : updateCheckState === 'up-to-date' ? (
            t('app.upToDate')
          ) : updateCheckState === 'offline' ? (
            t('app.updateOffline')
          ) : updateCheckState === 'unavailable' ? (
            t('app.updateUnavailable')
          ) : (
            t('app.version', { version: __APP_VERSION__ })
          )}
        </button>
      </Menu>

      <Dialog
        open={pwOpen}
        onOpenChange={setPwOpen}
        title={t('auth.changePassword')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" disabled={pwBusy} onClick={() => setPwOpen(false)}>
              {t('app.cancel')}
            </Button>
            <Button
              type="submit"
              form="change-password-form"
              variant="primary"
              loading={pwBusy}
            >
              {t('app.save')}
            </Button>
          </>
        }
      >
        <form id="change-password-form" onSubmit={handleChangePassword} className="space-y-3.5">
          {pwError && <Alert tone="danger" title={pwError} />}
          <div>
            <FieldLabel htmlFor="pw-current">{t('auth.currentPassword')}</FieldLabel>
            <DialogPasswordInput
              id="pw-current"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="pw-new">{t('auth.newPassword')}</FieldLabel>
            <DialogPasswordInput
              id="pw-new"
              required
              minLength={8}
              autoComplete="new-password"
              aria-describedby="pw-new-rule"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <p id="pw-new-rule" className="mt-1.5 text-xs text-[var(--ink-muted)]">
              {t('auth.passwordRule')}
            </p>
          </div>
          <div>
            <FieldLabel htmlFor="pw-confirm">{t('auth.confirmPassword')}</FieldLabel>
            <DialogPasswordInput
              id="pw-confirm"
              required
              minLength={8}
              autoComplete="new-password"
              invalid={Boolean(confirmError)}
              errorMessage={confirmError}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
        </form>
      </Dialog>
    </>
  );
}
