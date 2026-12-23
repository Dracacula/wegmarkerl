import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, KeyRound, LogOut, Settings, Shield } from 'lucide-react';
import {
  IconButton,
  Menu,
  MenuItem,
  MenuLink,
  MenuSeparator,
  SegmentedControl,
} from '@/components/ui';
import { useTheme, type Theme } from '@/theme/ThemeProvider';
import { useAuth } from '@/app/AuthContext';
import { useUpdateCheck, VersionCheckItem } from './VersionCheckItem';
import { getAppLocale } from '@/i18n';
import { ChangePasswordDialog, useChangePasswordForm } from './ChangePasswordDialog';
import { usePwaInstall } from '@/lib/pwaInstall';
import { getInitials } from '@/lib/formatters';
import { usePublicConfigOptional, useTemperatureUnit } from '@/lib/weather';
import type { Locale, TemperatureUnit } from '@/lib/types';

export interface SettingsMenuProps {
  showLogout?: boolean;
  hideAdminLink?: boolean;
  trigger?: ReactNode;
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
  const publicConfig = usePublicConfigOptional();
  const [tempUnit, setTempUnit] = useTemperatureUnit(
    publicConfig?.defaultTemperatureUnit ?? 'c'
  );
  const [open, setOpen] = useState(false);
  const updateCheck = useUpdateCheck(() => setOpen(false));

  const handleMenuOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) updateCheck.reset();
  };

  const password = useChangePasswordForm();
  const locale = getAppLocale();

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
          <MenuItem onSelect={password.handleOpenChangePassword}>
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
        <VersionCheckItem state={updateCheck.state} onCheck={updateCheck.check} />
      </Menu>

      <ChangePasswordDialog form={password} />
    </>
  );
}
