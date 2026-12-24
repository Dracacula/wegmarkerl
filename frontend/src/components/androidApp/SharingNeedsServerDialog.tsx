import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Dialog, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';
import { APP_PAGES_PATH } from '@/lib/androidApp';

export interface SharingNeedsServerDialogProps {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** In place of members and share links, which only work with a server. */
export function SharingNeedsServerDialog({ tripId, open, onOpenChange }: SharingNeedsServerDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('androidApp.sharing.title')} size="sm">
      <p className="text-sm text-[var(--ink-secondary)]">{t('androidApp.sharing.text')}</p>
      <a
        href={api.trips.exportUrl(tripId)}
        download
        onClick={() => onOpenChange(false)}
        className={buttonClass('primary', 'md', 'w-full mt-4 coarse:h-11')}
      >
        {t('androidApp.sharing.export')}
      </a>
      <Button
        variant="secondary"
        className="w-full mt-2 coarse:h-11"
        onClick={() => navigate(`${APP_PAGES_PATH}/connect?view=address`)}
      >
        {t('androidApp.start.connect')}
      </Button>
    </Dialog>
  );
}
