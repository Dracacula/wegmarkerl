import { useTranslation } from 'react-i18next';
import { Link2 } from 'lucide-react';
import { Badge, Button, Chip, FieldLabel, SectionLabel, Select } from '@/components/ui';
import { LinkListState } from './LinkListState';
import { ShareLinkRow } from './ShareLinkRow';
import { roleLabelKey, roleOptions } from './shareRules';
import type { useInviteLinks } from './peopleSharing';

const INVITE_EXPIRY_PRESETS = [
  { hours: 24, labelKey: 'sharing.expiry1d' },
  { hours: 168, labelKey: 'sharing.expiry7d' },
  { hours: 720, labelKey: 'sharing.expiry30d' },
] as const;

export function InviteLinkSection({ links }: { links: ReturnType<typeof useInviteLinks> }) {
  const { t } = useTranslation();
  const {
    inviteRole,
    setInviteRole,
    inviteHours,
    setInviteHours,
    invitesQuery,
    handleGenerate,
    createInviteMutation,
    setPendingRevoke,
    revokeInviteMutation,
  } = links;
  const buildInviteUrl = (token: string) => `${window.location.origin}/invite/${token}`;

  return (
    <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3.5">
      <SectionLabel>{t('sharing.inviteLinkTitle')}</SectionLabel>

      <form onSubmit={handleGenerate} className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="sm:w-40 shrink-0">
            <FieldLabel htmlFor="invite-role">{t('sharing.inviteRole')}</FieldLabel>
            <Select
              id="invite-role"
              value={inviteRole}
              onValueChange={(v) => setInviteRole(v as 'Editor' | 'Viewer')}
              options={roleOptions(['Editor', 'Viewer'], t)}
            />
          </div>

          <div className="flex-1 min-w-0">
            <FieldLabel>{t('sharing.expiresAt')}</FieldLabel>
            <div
              role="group"
              aria-label={t('sharing.expiresAt')}
              className="flex flex-wrap items-center gap-1.5"
            >
              {INVITE_EXPIRY_PRESETS.map((preset) => (
                <Chip
                  key={preset.hours}
                  selected={inviteHours === preset.hours}
                  onClick={() => setInviteHours(preset.hours)}
                >
                  {t(preset.labelKey)}
                </Chip>
              ))}
            </div>
          </div>
        </div>

        <Button
          type="submit"
          size="sm"
          variant="secondary"
          loading={createInviteMutation.isPending}
        >
          <Link2 className="h-3.5 w-3.5" />
          {t('sharing.generateInvite')}
        </Button>
      </form>

      <div className="space-y-2.5">
        <SectionLabel>{t('sharing.activeInvites')}</SectionLabel>
        <LinkListState
          query={invitesQuery}
          skeletonClass="h-20 w-full"
          emptyText={t('sharing.noInvites')}
        >
          {(inv) => (
            <ShareLinkRow
              key={inv.id ?? inv.token}
              badges={<Badge tone="primary">{t(roleLabelKey(inv.role))}</Badge>}
              expiresAt={inv.expiresAt}
              includeExpiryTime
              url={buildInviteUrl(inv.token)}
              copyAriaLabel={t('sharing.inviteLinkTitle')}
              revokeDisabled={revokeInviteMutation.isPending}
              onRequestRevoke={inv.id ? () => setPendingRevoke(inv) : undefined}
            />
          )}
        </LinkListState>
      </div>
    </div>
  );
}
