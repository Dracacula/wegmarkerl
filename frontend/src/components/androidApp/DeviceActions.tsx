import { useTranslation } from 'react-i18next';
import { HardDriveDownload, Map } from 'lucide-react';
import { MenuLink, MenuSeparator } from '@/components/ui';
import { APP_PAGES_PATH } from '@/lib/androidApp';

export function DeviceActions({ showServices }: { showServices: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <MenuSeparator />
      <MenuLink to={`${APP_PAGES_PATH}/backup`}>
        <HardDriveDownload className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
        <span>{t('androidApp.menu.backup')}</span>
      </MenuLink>
      {showServices && (
        <MenuLink to="/admin">
          <Map className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
          <span>{t('androidApp.menu.services')}</span>
        </MenuLink>
      )}
    </>
  );
}
