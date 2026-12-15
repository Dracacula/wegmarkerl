import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, Mail, X } from 'lucide-react';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import type { MyTripInvitationDto } from '@/lib/types';
import { makeToastError } from '@/lib/formatters';
import { Badge, Button, InsetPanel, SectionLabel, useToast } from '@/components/ui';

export const MY_INVITATIONS_QUERY_KEY = ['my-invitations'] as const;

export interface PendingInvitationsProps {
  enabled?: boolean;
}

/**
 * Trip invitations addressed to the signed-in user's email. Nothing is shared with the
 * user until they accept; declining simply removes the invitation.
 */
export function PendingInvitations({ enabled = true }: PendingInvitationsProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const { pushToast } = useToast();
  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);

  const invitationsQuery = useQuery({
    queryKey: MY_INVITATIONS_QUERY_KEY,
    queryFn: () => api.invitations.listMine(),
    enabled,
  });

  const acceptMutation = useMutation({
    mutationFn: (invitation: MyTripInvitationDto) => api.invitations.accept(invitation.id),
    onSuccess: (_result, invitation) => {
      queryClient.invalidateQueries({ queryKey: MY_INVITATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('trips.invitationAccepted', { title: invitation.tripTitle }) });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: MY_INVITATIONS_QUERY_KEY });
      toastError(err);
    },
  });

  const declineMutation = useMutation({
    mutationFn: (invitation: MyTripInvitationDto) => api.invitations.decline(invitation.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MY_INVITATIONS_QUERY_KEY });
      pushToast({ title: t('trips.invitationDeclined') });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: MY_INVITATIONS_QUERY_KEY });
      toastError(err);
    },
  });

  const invitations = invitationsQuery.data ?? [];
  if (invitations.length === 0) return null;

  const roleLabel = (role: MyTripInvitationDto['role']) =>
    role === 'Editor' ? t('trips.roleEditor') : t('trips.roleViewer');

  const busyId =
    (acceptMutation.isPending && acceptMutation.variables?.id) ||
    (declineMutation.isPending && declineMutation.variables?.id) ||
    null;

  return (
    <section aria-label={t('trips.invitationsTitle')} className="mb-6 space-y-2.5">
      <SectionLabel>{t('trips.invitationsTitle')}</SectionLabel>
      {invitations.map((inv) => (
        <InsetPanel
          key={inv.id}
          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              aria-hidden="true"
              className="h-8 w-8 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center shrink-0"
            >
              <Mail className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-medium text-[var(--ink-primary)] truncate">
                  {inv.tripTitle}
                </span>
                <Badge tone="neutral" className="shrink-0">
                  {roleLabel(inv.role)}
                </Badge>
              </div>
              {inv.invitedByDisplayName && (
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {t('trips.invitedBy', { name: inv.invitedByDisplayName })}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="ghost"
              disabled={Boolean(busyId)}
              loading={declineMutation.isPending && busyId === inv.id}
              onClick={() => declineMutation.mutate(inv)}
            >
              <X className="h-3.5 w-3.5" />
              {t('trips.declineInvitation')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={Boolean(busyId)}
              loading={acceptMutation.isPending && busyId === inv.id}
              onClick={() => acceptMutation.mutate(inv)}
            >
              <Check className="h-3.5 w-3.5" />
              {t('trips.acceptInvitation')}
            </Button>
          </div>
        </InsetPanel>
      ))}
    </section>
  );
}
