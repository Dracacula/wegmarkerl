import { useTranslation } from 'react-i18next';
import { Mail, Trash2, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  FieldLabel,
  IconButton,
  Input,
  InsetPanel,
  SectionLabel,
  Select,
} from '@/components/ui';
import { roleLabelKey, roleOptions } from './shareRules';
import type { useEmailInvitations } from './peopleSharing';

export function EmailInviteSection({
  invitations,
}: {
  invitations: ReturnType<typeof useEmailInvitations>;
}) {
  const { t } = useTranslation();
  const {
    email,
    setEmail,
    role,
    setRole,
    emailInvites,
    handleAdd,
    addMemberMutation,
    setPendingRevoke,
    revokeEmailInviteMutation,
  } = invitations;

  return (
    <>
      <form
        onSubmit={handleAdd}
        className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5"
      >
        <FieldLabel htmlFor="collab-email">{t('sharing.addByEmail')}</FieldLabel>
        <p className="text-xs text-[var(--ink-muted)]">
          {t('sharing.addByEmailHint')}
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            id="collab-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('sharing.emailPlaceholder')}
            className="sm:flex-1 min-w-0"
          />
          <Select
            value={role}
            onValueChange={(v) => setRole(v as 'Editor' | 'Viewer')}
            ariaLabel={t('sharing.inviteRole')}
            className="w-full sm:w-32 shrink-0"
            options={roleOptions(['Editor', 'Viewer'], t)}
          />
          <Button
            type="submit"
            variant="primary"
            className="shrink-0"
            loading={addMemberMutation.isPending}
            disabled={!email.trim()}
          >
            <UserPlus className="h-4 w-4" />
            {t('sharing.addMember')}
          </Button>
        </div>
      </form>

      {emailInvites.length > 0 && (
        <div className="space-y-2">
          <SectionLabel>{t('sharing.pendingInvitations')}</SectionLabel>
          {emailInvites.map((inv) => (
            <InsetPanel
              key={inv.id}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  className="h-8 w-8 rounded-full bg-[var(--surface-inset)] text-[var(--ink-muted)] inline-flex items-center justify-center shrink-0"
                >
                  <Mail className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 text-sm font-medium text-[var(--ink-primary)] truncate">
                  {inv.email}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge tone="walk">{t('sharing.pendingBadge')}</Badge>
                <Badge tone="neutral">{t(roleLabelKey(inv.role))}</Badge>
                <IconButton
                  variant="ghost"
                  className="text-[var(--danger-ink)]"
                  disabled={revokeEmailInviteMutation.isPending}
                  onClick={() => setPendingRevoke(inv)}
                  aria-label={t('sharing.revokeInvitation')}
                  title={t('sharing.revokeInvitation')}
                >
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            </InsetPanel>
          ))}
        </div>
      )}
    </>
  );
}
