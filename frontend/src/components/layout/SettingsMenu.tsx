import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyPlus, Download, KeyRound, LogOut, Settings, Shield } from 'lucide-react';
import { IconButton, Menu, MenuItem, MenuLink, MenuSeparator } from '@/components/ui';
import { useAuth } from '@/app/AuthContext';
import { DeviceActions } from '@/components/androidApp/DeviceActions';
import { PlaceRow } from '@/components/androidApp/PlaceRow';
import { useAppVersionCheck } from '@/components/androidApp/useAppVersionCheck';
import { useMenuPlace } from '@/components/androidApp/useMenuPlace';
import { androidApp, isAndroidApp, useAppState } from '@/lib/androidApp';
import { AccountHeader } from './AccountHeader';
import { PreferencesBlock } from './PreferencesBlock';
import { useUpdateCheck, VersionCheckItem } from './VersionCheckItem';
import { ChangePasswordDialog, useChangePasswordForm } from './ChangePasswordDialog';
import { usePwaInstall } from '@/lib/pwaInstall';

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
  const { user, logout } = useAuth();
  const { canInstall, install } = usePwaInstall();
  const place = useMenuPlace();
  const app = useAppState();
  const [open, setOpen] = useState(false);
  const updateCheck = useUpdateCheck(() => setOpen(false));
  const appCheck = useAppVersionCheck(() => setOpen(false));

  const handleMenuOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) return;
    updateCheck.reset();
    appCheck.reset();
  };

  const password = useChangePasswordForm();

  const hasAccounts = place === 'browser' || place === 'server';
  const showInstall = place === 'browser' && canInstall;
  const showCopyTrips = place === 'server' && Boolean(user) && (app?.phoneTrips ?? 0) > 0;
  const showAdminLink = !hideAdminLink && user?.role === 'Admin';
  const showSignOut = showLogout && Boolean(user);
  const hasActions = showInstall || showCopyTrips || Boolean(user) || showAdminLink || showSignOut;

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
        {place === 'device' && (
          <>
            <PlaceRow place="device" />
            <MenuSeparator />
          </>
        )}

        {hasAccounts && (user || place === 'server') && (
          <>
            {user && <AccountHeader user={user} />}
            {place === 'server' && <PlaceRow place="server" />}
            <MenuSeparator />
          </>
        )}

        <PreferencesBlock />

        {place === 'device' && <DeviceActions showServices={!hideAdminLink} />}

        {hasAccounts && (
          <>
            {hasActions && <MenuSeparator />}

            {showInstall && (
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

            {showCopyTrips && (
              <MenuItem
                onSelect={() => {
                  void androidApp.openPage('copy');
                }}
              >
                <CopyPlus className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <span>{t('androidApp.menu.copyTrips')}</span>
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
          </>
        )}

        <MenuSeparator />
        {isAndroidApp() ? (
          <VersionCheckItem state={appCheck.state} version={appCheck.version} onCheck={appCheck.check} />
        ) : (
          <VersionCheckItem state={updateCheck.state} onCheck={updateCheck.check} />
        )}
      </Menu>

      <ChangePasswordDialog form={password} />
    </>
  );
}
