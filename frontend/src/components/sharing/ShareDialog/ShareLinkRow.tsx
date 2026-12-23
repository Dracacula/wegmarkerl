import React from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, Trash2 } from 'lucide-react';
import { formatExpiry } from '@/lib/formatters';
import { CopyField, IconButton, InsetPanel, Menu, MenuItem } from '@/components/ui';

export function ShareLinkRow({
  title,
  badges,
  expiresAt,
  includeExpiryTime = false,
  url,
  copyAriaLabel,
  onRequestRevoke,
  revokeDisabled = false,
}: {
  title?: string;
  badges: React.ReactNode;
  expiresAt?: string | null;
  includeExpiryTime?: boolean;
  url: string;
  copyAriaLabel: string;
  onRequestRevoke?: () => void;
  revokeDisabled?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <InsetPanel className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {title && (
            <div className="text-sm sm:text-[13px] font-semibold text-[var(--ink-primary)] truncate">
              {title}
            </div>
          )}
          <div className={`flex flex-wrap items-center gap-1.5 ${title ? 'mt-1' : ''}`}>
            {badges}
            {expiresAt && (
              <span className="text-xs font-numeric text-[var(--ink-muted)]">
                {t('sharing.expiresOn', {
                  date: formatExpiry(expiresAt, includeExpiryTime),
                })}
              </span>
            )}
          </div>
        </div>
        {onRequestRevoke && (
          <Menu
            align="end"
            trigger={
              <IconButton
                variant="ghost"
                aria-label={t('timeline.moreActions')}
                title={t('timeline.moreActions')}
                disabled={revokeDisabled}
                className="shrink-0 -me-1 -mt-1"
              >
                <MoreHorizontal className="h-4 w-4" />
              </IconButton>
            }
          >
            <MenuItem
              tone="danger"
              disabled={revokeDisabled}
              onSelect={onRequestRevoke}
            >
              <Trash2 className="h-4 w-4" />
              {t('sharing.revoke')}
            </MenuItem>
          </Menu>
        )}
      </div>

      <CopyField
        value={url}
        ariaLabel={copyAriaLabel}
        openHref={url}
        openLabel={t('sharing.openLink')}
      />
    </InsetPanel>
  );
}
