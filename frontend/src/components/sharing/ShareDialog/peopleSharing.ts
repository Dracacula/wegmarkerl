import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type {
  InviteDto,
  MemberDto,
  TripEmailInvitationDto,
  TripRole,
} from '@/lib/types';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import { removeCachedTrip } from '@/lib/offline';
import { makeToastError } from '@/lib/formatters';
import { useToast } from '@/components/ui';

const emailInvitationsKey = (tripId: string) => ['trip-email-invitations', tripId] as const;
const invitesKey = (tripId: string) => ['trip-invites', tripId] as const;

export function useShareToasts() {
  const { pushToast } = useToast();
  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);
  return { pushToast, toastError };
}

export function useMemberActions(tripId: string, onChanged: () => void) {
  const { t } = useTranslation();
  const { pushToast, toastError } = useShareToasts();
  const [pendingRemove, setPendingRemove] = useState<MemberDto | null>(null);

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, nextRole }: { userId: string; nextRole: TripRole }) =>
      api.members.updateRole(tripId, userId, nextRole),
    onSuccess: () => {
      onChanged();
    },
    onError: toastError,
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => api.members.remove(tripId, userId),
    onSuccess: () => {
      setPendingRemove(null);
      onChanged();
      pushToast({ title: t('sharing.memberRemoved') });
    },
    onError: toastError,
  });

  return { pendingRemove, setPendingRemove, updateRoleMutation, removeMemberMutation };
}

export function useEmailInvitations(tripId: string, enabled: boolean) {
  const { t } = useTranslation();
  const { pushToast, toastError } = useShareToasts();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'Editor' | 'Viewer'>('Editor');
  const [pendingRevoke, setPendingRevoke] = useState<TripEmailInvitationDto | null>(null);

  const emailInvitesQuery = useQuery({
    queryKey: emailInvitationsKey(tripId),
    queryFn: () => api.members.listEmailInvitations(tripId),
    enabled,
  });

  // Adding by email only creates a pending invitation; the person joins after accepting.
  const addMemberMutation = useMutation({
    mutationFn: () => api.members.add(tripId, { email: email.trim(), role }),
    onSuccess: (invitation) => {
      setEmail('');
      queryClient.invalidateQueries({ queryKey: emailInvitationsKey(tripId) });
      pushToast({
        title: t('sharing.invitationSent', { email: invitation.email }),
      });
    },
    onError: toastError,
  });

  const revokeEmailInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      api.members.revokeEmailInvitation(tripId, invitationId),
    onSuccess: () => {
      setPendingRevoke(null);
      queryClient.invalidateQueries({ queryKey: emailInvitationsKey(tripId) });
      pushToast({ title: t('sharing.invitationRevoked') });
    },
    onError: toastError,
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    addMemberMutation.mutate();
  };

  return {
    email,
    setEmail,
    role,
    setRole,
    emailInvites: emailInvitesQuery.data ?? [],
    handleAdd,
    addMemberMutation,
    pendingRevoke,
    setPendingRevoke,
    revokeEmailInviteMutation,
  };
}

export function useInviteLinks(tripId: string, enabled: boolean) {
  const { t } = useTranslation();
  const { pushToast, toastError } = useShareToasts();
  const queryClient = useQueryClient();
  const [inviteRole, setInviteRole] = useState<'Editor' | 'Viewer'>('Editor');
  const [inviteHours, setInviteHours] = useState<number>(168);
  const [pendingRevoke, setPendingRevoke] = useState<InviteDto | null>(null);

  const invitesQuery = useQuery({
    queryKey: invitesKey(tripId),
    queryFn: () => api.members.listInvites(tripId),
    enabled,
  });

  const createInviteMutation = useMutation({
    mutationFn: () =>
      api.members.createInvite(tripId, {
        role: inviteRole,
        expiresInHours: inviteHours,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<InviteDto[]>(
        invitesKey(tripId),
        (prev) => [created, ...(prev ?? []).filter((i) => i.token !== created.token)]
      );
      queryClient.invalidateQueries({ queryKey: invitesKey(tripId) });
      pushToast({ title: t('sharing.inviteCreated') });
    },
    onError: toastError,
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: string) => api.members.revokeInvite(tripId, inviteId),
    onSuccess: () => {
      setPendingRevoke(null);
      queryClient.invalidateQueries({ queryKey: invitesKey(tripId) });
      pushToast({ title: t('sharing.inviteRevoked') });
    },
    onError: toastError,
  });

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    createInviteMutation.mutate();
  };

  return {
    inviteRole,
    setInviteRole,
    inviteHours,
    setInviteHours,
    invitesQuery,
    handleGenerate,
    createInviteMutation,
    pendingRevoke,
    setPendingRevoke,
    revokeInviteMutation,
  };
}

export function useLeaveTrip(tripId: string, onLeftTrip?: () => void) {
  const { t } = useTranslation();
  const { pushToast, toastError } = useShareToasts();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const leaveTripMutation = useMutation({
    mutationFn: () => api.trips.leave(tripId),
    onSuccess: async () => {
      setConfirmOpen(false);
      await removeCachedTrip(tripId).catch(() => {});
      queryClient.removeQueries({ queryKey: ['trip', tripId] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('sharing.leftTrip') });
      onLeftTrip?.();
    },
    onError: toastError,
  });

  return { confirmOpen, setConfirmOpen, leaveTripMutation };
}
