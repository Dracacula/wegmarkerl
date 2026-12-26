import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui';
import { APP_PAGES_PATH, androidApp, hostOf, useAppState } from '@/lib/androidApp';
import { PlaceChip } from './PlaceChip';

export function PlaceRow({ place }: { place: 'device' | 'server' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const app = useAppState();
  const name =
    place === 'device'
      ? t('androidApp.place.device')
      : t('androidApp.place.server', { host: hostOf(app?.serverOrigin ?? window.location.origin) });

  return (
    <DropdownMenuItem
      className="py-1.5 gap-2.5"
      aria-label={t('androidApp.place.ariaLabel', { place: name })}
      onSelect={() => {
        if (place === 'device') navigate(`${APP_PAGES_PATH}/connect`);
        else void androidApp.openPage('connect');
      }}
    >
      <PlaceChip place={place} active />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-[var(--ink-muted)] truncate">{t('androidApp.place.label')}</span>
        <span className="block text-sm font-semibold text-[var(--ink-primary)] truncate">{name}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
    </DropdownMenuItem>
  );
}
