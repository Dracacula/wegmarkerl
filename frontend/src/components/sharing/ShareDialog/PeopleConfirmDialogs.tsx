import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui';
import type {
  useEmailInvitations,
  useInviteLinks,
  useLeaveTrip,
  useMemberActions,
} from './peopleSharing';

export function PeopleConfirmDialogs({
  leave,
  actions,
  invitations,
  links,
}: {
  leave: ReturnType<typeof useLeaveTrip>;
  actions: ReturnType<typeof useMemberActions>;
  invitations: ReturnType<typeof useEmailInvitations>;
  links: ReturnType<typeof useInviteLinks>;
}) {
  const { t } = useTranslation();
  const { confirmOpen, setConfirmOpen, leaveTripMutation } = leave;
  const { pendingRemove, setPendingRemove, removeMemberMutation } = actions;
  const {
    pendingRevoke: pendingEmail,
    setPendingRevoke: setPendingEmail,
    revokeEmailInviteMutation,
  } = invitations;
  const {
    pendingRevoke: pendingLink,
    setPendingRevoke: setPendingLink,
    revokeInviteMutation,
  } = links;

  return (
    <>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !leaveTripMutation.isPending) setConfirmOpen(false);
        }}
        title={t('sharing.leaveTrip')}
        description={t('sharing.confirmLeaveTrip')}
        confirmLabel={t('sharing.leaveTrip')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={leaveTripMutation.isPending}
        onConfirm={() => {
          leaveTripMutation.mutate();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        onOpenChange={(open) => {
          if (!open && !removeMemberMutation.isPending) setPendingRemove(null);
        }}
        title={t('app.delete')}
        description={t('sharing.confirmRemove', {
          name: pendingRemove?.displayName ?? pendingRemove?.email ?? '',
        })}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={removeMemberMutation.isPending}
        onConfirm={() => {
          if (pendingRemove) {
            removeMemberMutation.mutate(pendingRemove.userId);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingEmail)}
        onOpenChange={(open) => {
          if (!open && !revokeEmailInviteMutation.isPending)
            setPendingEmail(null);
        }}
        title={t('sharing.revokeInvitation')}
        description={t('sharing.confirmRevokeInvitation', {
          email: pendingEmail?.email ?? '',
        })}
        confirmLabel={t('sharing.revoke')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={revokeEmailInviteMutation.isPending}
        onConfirm={() => {
          if (pendingEmail) {
            revokeEmailInviteMutation.mutate(pendingEmail.id);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingLink)}
        onOpenChange={(open) => {
          if (!open && !revokeInviteMutation.isPending) setPendingLink(null);
        }}
        title={t('sharing.revoke')}
        description={t('sharing.confirmRevoke')}
        confirmLabel={t('sharing.revoke')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={revokeInviteMutation.isPending}
        onConfirm={() => {
          if (pendingLink?.id) {
            revokeInviteMutation.mutate(pendingLink.id);
          }
        }}
      />
    </>
  );
}
