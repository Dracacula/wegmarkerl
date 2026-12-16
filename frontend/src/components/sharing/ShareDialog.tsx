import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Link2,
  Lock,
  LogOut,
  Mail,
  MoreHorizontal,
  Ticket,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  InviteDto,
  MemberDto,
  ShareLinkDto,
  ShareScopeType,
  TripDetailDto,
  TripEmailInvitationDto,
  TripRole,
} from '@/lib/types';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import { removeCachedTrip } from '@/lib/offline';
import {
  errorMessage,
  formatExpiry,
  getInitials,
  makeToastError,
} from '@/lib/formatters';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Chip,
  ConfirmDialog,
  CopyField,
  Dialog,
  FieldLabel,
  IconButton,
  Input,
  InsetPanel,
  Menu,
  MenuItem,
  SectionLabel,
  SegmentedControl,
  Select,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '@/components/ui';

export interface ShareDialogProps {
  tripId: string;
  tripTitle?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: 'people' | 'public';
  trip?: TripDetailDto;
  members?: MemberDto[];
  isOwner?: boolean;
  onChanged?: () => void;
  onLeftTrip?: () => void;
}

const INVITE_EXPIRY_PRESETS = [
  { hours: 24, labelKey: 'sharing.expiry1d' },
  { hours: 168, labelKey: 'sharing.expiry7d' },
  { hours: 720, labelKey: 'sharing.expiry30d' },
] as const;

function ShareLinkRow({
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

export interface PeopleSharePanelProps {
  tripId: string;
  members: MemberDto[];
  isOwner: boolean;
  enabled: boolean;
  onChanged: () => void;
  onLeftTrip?: () => void;
}

export function PeopleSharePanel({
  tripId,
  members,
  isOwner,
  enabled,
  onChanged,
  onLeftTrip,
}: PeopleSharePanelProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'Editor' | 'Viewer'>('Editor');
  const [inviteRole, setInviteRole] = useState<'Editor' | 'Viewer'>('Editor');
  const [inviteHours, setInviteHours] = useState<number>(168);

  const [pendingRemoveMember, setPendingRemoveMember] = useState<MemberDto | null>(null);
  const [pendingRevokeInvite, setPendingRevokeInvite] = useState<InviteDto | null>(null);
  const [pendingRevokeEmailInvite, setPendingRevokeEmailInvite] =
    useState<TripEmailInvitationDto | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  const invitesQuery = useQuery({
    queryKey: ['trip-invites', tripId],
    queryFn: () => api.members.listInvites(tripId),
    enabled: enabled && isOwner,
  });

  const emailInvitesQuery = useQuery({
    queryKey: ['trip-email-invitations', tripId],
    queryFn: () => api.members.listEmailInvitations(tripId),
    enabled: enabled && isOwner,
  });

  // Adding by email only creates a pending invitation; the person joins after accepting.
  const addMemberMutation = useMutation({
    mutationFn: () => api.members.add(tripId, { email: email.trim(), role }),
    onSuccess: (invitation) => {
      setEmail('');
      queryClient.invalidateQueries({
        queryKey: ['trip-email-invitations', tripId],
      });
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
      setPendingRevokeEmailInvite(null);
      queryClient.invalidateQueries({
        queryKey: ['trip-email-invitations', tripId],
      });
      pushToast({ title: t('sharing.invitationRevoked') });
    },
    onError: toastError,
  });

  const emailInvites = emailInvitesQuery.data ?? [];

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
      setPendingRemoveMember(null);
      onChanged();
      pushToast({ title: t('sharing.memberRemoved') });
    },
    onError: toastError,
  });

  const createInviteMutation = useMutation({
    mutationFn: () =>
      api.members.createInvite(tripId, {
        role: inviteRole,
        expiresInHours: inviteHours,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<InviteDto[]>(
        ['trip-invites', tripId],
        (prev) => [created, ...(prev ?? []).filter((i) => i.token !== created.token)]
      );
      queryClient.invalidateQueries({ queryKey: ['trip-invites', tripId] });
      pushToast({ title: t('sharing.inviteCreated') });
    },
    onError: toastError,
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: string) => api.members.revokeInvite(tripId, inviteId),
    onSuccess: () => {
      setPendingRevokeInvite(null);
      queryClient.invalidateQueries({ queryKey: ['trip-invites', tripId] });
      pushToast({ title: t('sharing.inviteRevoked') });
    },
    onError: toastError,
  });

  const leaveTripMutation = useMutation({
    mutationFn: () => api.trips.leave(tripId),
    onSuccess: async () => {
      setConfirmLeaveOpen(false);
      await removeCachedTrip(tripId).catch(() => {});
      queryClient.removeQueries({ queryKey: ['trip', tripId] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('sharing.leftTrip') });
      onLeftTrip?.();
    },
    onError: toastError,
  });

  const ownerCount = members.filter((m) => m.role === 'Owner').length;

  const roleLabel = (r: TripRole) => {
    if (r === 'Owner') return t('trips.roleOwner');
    if (r === 'Editor') return t('trips.roleEditor');
    return t('trips.roleViewer');
  };

  const buildInviteUrl = (token: string) => `${window.location.origin}/invite/${token}`;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    addMemberMutation.mutate();
  };

  const handleGenerateInvite = (e: React.FormEvent) => {
    e.preventDefault();
    createInviteMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {members.map((m) => {
          const isSoleOwner = m.role === 'Owner' && ownerCount <= 1;
          return (
            <InsetPanel
              key={m.userId}
              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  className="h-8 w-8 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-xs font-semibold inline-flex items-center justify-center shrink-0"
                >
                  {getInitials(m.displayName || m.email)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                    {m.displayName}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] truncate">{m.email}</div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isOwner ? (
                  <>
                    <Select
                      size="sm"
                      value={m.role}
                      onValueChange={(v) =>
                        updateRoleMutation.mutate({
                          userId: m.userId,
                          nextRole: v as TripRole,
                        })
                      }
                      disabled={isSoleOwner || updateRoleMutation.isPending}
                      ariaLabel={t('admin.role')}
                      className="w-28"
                      options={[
                        { value: 'Owner', label: t('trips.roleOwner') },
                        { value: 'Editor', label: t('trips.roleEditor') },
                        { value: 'Viewer', label: t('trips.roleViewer') },
                      ]}
                    />
                    <IconButton
                      variant="ghost"
                      className="text-[var(--danger-ink)]"
                      disabled={isSoleOwner || removeMemberMutation.isPending}
                      onClick={() => setPendingRemoveMember(m)}
                      aria-label={t('app.delete')}
                      title={t('app.delete')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </>
                ) : (
                  <Badge tone="neutral">{roleLabel(m.role)}</Badge>
                )}
              </div>
            </InsetPanel>
          );
        })}
      </div>

      {isOwner && (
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
                options={[
                  { value: 'Editor', label: t('trips.roleEditor') },
                  { value: 'Viewer', label: t('trips.roleViewer') },
                ]}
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
                    <Badge tone="neutral">{roleLabel(inv.role)}</Badge>
                    <IconButton
                      variant="ghost"
                      className="text-[var(--danger-ink)]"
                      disabled={revokeEmailInviteMutation.isPending}
                      onClick={() => setPendingRevokeEmailInvite(inv)}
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

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3.5">
            <SectionLabel>{t('sharing.inviteLinkTitle')}</SectionLabel>

            <form onSubmit={handleGenerateInvite} className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="sm:w-40 shrink-0">
                  <FieldLabel htmlFor="invite-role">{t('sharing.inviteRole')}</FieldLabel>
                  <Select
                    id="invite-role"
                    value={inviteRole}
                    onValueChange={(v) => setInviteRole(v as 'Editor' | 'Viewer')}
                    options={[
                      { value: 'Editor', label: t('trips.roleEditor') },
                      { value: 'Viewer', label: t('trips.roleViewer') },
                    ]}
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
              {invitesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : invitesQuery.isError ? (
                <Alert
                  tone="danger"
                  title={t('app.loadFailed')}
                  description={errorMessage(invitesQuery.error)}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => invitesQuery.refetch()}
                    >
                      {t('app.retry')}
                    </Button>
                  }
                />
              ) : !invitesQuery.data || invitesQuery.data.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">{t('sharing.noInvites')}</p>
              ) : (
                <div className="space-y-2.5">
                  {invitesQuery.data.map((inv) => {
                    const inviteUrl = buildInviteUrl(inv.token);
                    return (
                      <ShareLinkRow
                        key={inv.id ?? inv.token}
                        badges={<Badge tone="primary">{roleLabel(inv.role)}</Badge>}
                        expiresAt={inv.expiresAt}
                        includeExpiryTime
                        url={inviteUrl}
                        copyAriaLabel={t('sharing.inviteLinkTitle')}
                        revokeDisabled={revokeInviteMutation.isPending}
                        onRequestRevoke={
                          inv.id ? () => setPendingRevokeInvite(inv) : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {!isOwner && (
        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            {t('sharing.leaveTripHint')}
          </p>
          <Button
            size="sm"
            variant="ghost"
            className="text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] shrink-0 coarse:h-11"
            loading={leaveTripMutation.isPending}
            onClick={() => setConfirmLeaveOpen(true)}
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('sharing.leaveTrip')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmLeaveOpen}
        onOpenChange={(open) => {
          if (!open && !leaveTripMutation.isPending) setConfirmLeaveOpen(false);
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
        open={Boolean(pendingRemoveMember)}
        onOpenChange={(open) => {
          if (!open && !removeMemberMutation.isPending) setPendingRemoveMember(null);
        }}
        title={t('app.delete')}
        description={t('sharing.confirmRemove', {
          name: pendingRemoveMember?.displayName ?? pendingRemoveMember?.email ?? '',
        })}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={removeMemberMutation.isPending}
        onConfirm={() => {
          if (pendingRemoveMember) {
            removeMemberMutation.mutate(pendingRemoveMember.userId);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingRevokeEmailInvite)}
        onOpenChange={(open) => {
          if (!open && !revokeEmailInviteMutation.isPending)
            setPendingRevokeEmailInvite(null);
        }}
        title={t('sharing.revokeInvitation')}
        description={t('sharing.confirmRevokeInvitation', {
          email: pendingRevokeEmailInvite?.email ?? '',
        })}
        confirmLabel={t('sharing.revoke')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={revokeEmailInviteMutation.isPending}
        onConfirm={() => {
          if (pendingRevokeEmailInvite) {
            revokeEmailInviteMutation.mutate(pendingRevokeEmailInvite.id);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingRevokeInvite)}
        onOpenChange={(open) => {
          if (!open && !revokeInviteMutation.isPending) setPendingRevokeInvite(null);
        }}
        title={t('sharing.revoke')}
        description={t('sharing.confirmRevoke')}
        confirmLabel={t('sharing.revoke')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={revokeInviteMutation.isPending}
        onConfirm={() => {
          if (pendingRevokeInvite?.id) {
            revokeInviteMutation.mutate(pendingRevokeInvite.id);
          }
        }}
      />
    </div>
  );
}

export interface PublicSharePanelProps {
  tripId: string;
  tripTitle?: string;
  trip?: TripDetailDto;
  enabled: boolean;
}

export function PublicSharePanel({
  tripId,
  tripTitle,
  trip,
  enabled,
}: PublicSharePanelProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);

  const [label, setLabel] = useState('');
  const [scopeType, setScopeType] = useState<ShareScopeType>('FullTrip');
  const [selectedDayIds, setSelectedDayIds] = useState<string[]>([]);
  const [selectedStopIds, setSelectedStopIds] = useState<string[]>([]);
  const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
  const [includeTickets, setIncludeTickets] = useState(false);
  const [includeJournal, setIncludeJournal] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [pendingRevokeShare, setPendingRevokeShare] = useState<ShareLinkDto | null>(null);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const days = trip?.days ?? [];
  const daysWithStops = useMemo(() => days.filter((d) => d.stops.length > 0), [days]);

  const sharesQuery = useQuery({
    queryKey: ['trip-shares', tripId],
    queryFn: () => api.shares.list(tripId),
    enabled,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.shares.create(tripId, {
        label: label.trim() || trip?.title || tripTitle || t('sharing.tabPublicLink'),
        scopeType,
        scopedDayIds: scopeType === 'Days' ? selectedDayIds : [],
        scopedStopIds: scopeType === 'Stops' ? selectedStopIds : [],
        includePrivateNotes: scopeType === 'Journal' ? false : includePrivateNotes,
        includeTickets: scopeType === 'Journal' ? false : includeTickets,
        includeJournal: scopeType === 'FullTrip' ? includeJournal : false,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59Z`).toISOString() : null,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<ShareLinkDto[]>(['trip-shares', tripId], (prev) => [
        created,
        ...(prev ?? []).filter((s) => s.id !== created.id),
      ]);
      queryClient.invalidateQueries({ queryKey: ['trip-shares', tripId] });
      setLabel('');
      setSelectedDayIds([]);
      setSelectedStopIds([]);
      setIncludePrivateNotes(false);
      setIncludeTickets(false);
      setIncludeJournal(false);
      setExpiresAt('');
      pushToast({ title: t('sharing.shareCreated') });
    },
    onError: toastError,
  });

  const revokeMutation = useMutation({
    mutationFn: (shareId: string) => api.shares.revoke(tripId, shareId),
    onSuccess: () => {
      setPendingRevokeShare(null);
      queryClient.invalidateQueries({ queryKey: ['trip-shares', tripId] });
      pushToast({ title: t('sharing.shareRevoked') });
    },
    onError: toastError,
  });

  const toggleDay = (id: string) => {
    setSelectedDayIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleStop = (id: string) => {
    setSelectedStopIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const buildShareUrl = (token: string) => `${window.location.origin}/s/${token}`;

  const scopeLabel = (scope: ShareScopeType) => {
    if (scope === 'Days') return t('sharing.scopeDays');
    if (scope === 'Stops') return t('sharing.scopeStops');
    if (scope === 'Journal') return t('sharing.scopeJournal');
    return t('sharing.scopeFullTrip');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="space-y-3.5">
        <div>
          <FieldLabel htmlFor="share-label">{t('sharing.shareLabel')}</FieldLabel>
          <Input
            id="share-label"
            maxLength={200}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('sharing.shareLabelPlaceholder')}
          />
        </div>

        <div>
          <FieldLabel>{t('sharing.scopeLabel')}</FieldLabel>
          <SegmentedControl<ShareScopeType>
            value={scopeType}
            onValueChange={setScopeType}
            ariaLabel={t('sharing.scopeLabel')}
            options={[
              { value: 'FullTrip', label: t('sharing.scopeFullTrip') },
              { value: 'Days', label: t('sharing.scopeDays') },
              { value: 'Stops', label: t('sharing.scopeStops') },
              { value: 'Journal', label: t('sharing.scopeJournal') },
            ]}
          />
        </div>

        {scopeType === 'Days' && (
          <InsetPanel className="space-y-1 max-h-48 overflow-y-auto atlas-scroll">
            <SectionLabel className="mb-1">{t('sharing.selectDays')}</SectionLabel>
            {days.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                {t('sharing.noDaysAvailable')}
              </p>
            ) : (
              days.map((day) => (
                <Checkbox
                  key={day.id}
                  checked={selectedDayIds.includes(day.id)}
                  onChange={() => toggleDay(day.id)}
                  className="min-h-9 py-1"
                  label={
                    <>
                      <span className="font-medium truncate">{day.title}</span>
                      <span className="text-[var(--ink-muted)] font-numeric shrink-0">
                        ({day.stops.length})
                      </span>
                    </>
                  }
                />
              ))
            )}
          </InsetPanel>
        )}

        {scopeType === 'Stops' && (
          <InsetPanel className="space-y-2 max-h-52 overflow-y-auto atlas-scroll">
            <SectionLabel>{t('sharing.selectStops')}</SectionLabel>
            {daysWithStops.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                {t('sharing.noStopsAvailable')}
              </p>
            ) : (
              daysWithStops.map((day) => (
                <div key={day.id} className="space-y-0.5">
                  <div className="text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wide pt-1">
                    {day.title}
                  </div>
                  {day.stops.map((stop) => (
                    <Checkbox
                      key={stop.id}
                      checked={selectedStopIds.includes(stop.id)}
                      onChange={() => toggleStop(stop.id)}
                      className="min-h-9 py-1 ps-1.5"
                      label={<span className="truncate">{stop.title}</span>}
                    />
                  ))}
                </div>
              ))
            )}
          </InsetPanel>
        )}

        {scopeType !== 'Journal' ? (
          <InsetPanel className="space-y-1">
            <Checkbox
              checked={includePrivateNotes}
              onChange={setIncludePrivateNotes}
              label={
                <>
                  <Lock className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                  <span>{t('sharing.includePrivateNotes')}</span>
                </>
              }
            />
            <Checkbox
              checked={includeTickets}
              onChange={setIncludeTickets}
              label={
                <>
                  <Ticket className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                  <span>{t('sharing.includeTickets')}</span>
                </>
              }
            />
            {scopeType === 'FullTrip' && (
              <Checkbox
                checked={includeJournal}
                onChange={setIncludeJournal}
                label={
                  <>
                    <BookOpen className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                    <span>{t('sharing.includeJournal')}</span>
                  </>
                }
              />
            )}
            <p className="text-xs text-[var(--ink-muted)] pt-1">
              {t('sharing.privacyHint')}
            </p>
          </InsetPanel>
        ) : (
          <InsetPanel>
            <p className="text-xs text-[var(--ink-muted)]">
              {t('sharing.journalScopeHint')}
            </p>
          </InsetPanel>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="sm:flex-1 min-w-0">
            <FieldLabel htmlFor="share-expires" hint={t('app.optional')}>
              {t('sharing.expiresAt')}
            </FieldLabel>
            <Input
              id="share-expires"
              type="date"
              min={todayIso}
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            className="shrink-0 justify-center"
            loading={createMutation.isPending}
            disabled={
              (scopeType === 'Days' && selectedDayIds.length === 0) ||
              (scopeType === 'Stops' && selectedStopIds.length === 0)
            }
          >
            <Link2 className="h-4 w-4" />
            {t('sharing.createShare')}
          </Button>
        </div>
      </form>

      <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
        <SectionLabel>{t('sharing.activeLinks')}</SectionLabel>
        {sharesQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : sharesQuery.isError ? (
          <Alert
            tone="danger"
            title={t('app.loadFailed')}
            description={errorMessage(sharesQuery.error)}
            action={
              <Button size="sm" variant="secondary" onClick={() => sharesQuery.refetch()}>
                {t('app.retry')}
              </Button>
            }
          />
        ) : !sharesQuery.data || sharesQuery.data.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">{t('sharing.noShareLinks')}</p>
        ) : (
          <div className="space-y-2.5">
            {sharesQuery.data.map((link) => {
              const shareUrl = buildShareUrl(link.token);
              return (
                <ShareLinkRow
                  key={link.id}
                  title={link.label}
                  badges={
                    <>
                      <Badge tone="primary">{scopeLabel(link.scopeType)}</Badge>
                      {link.includeJournal && (
                        <Badge tone="primary">{t('atlas.journal.title')}</Badge>
                      )}
                      {link.includePrivateNotes && (
                        <Badge tone="walk">{t('timeline.privateNote')}</Badge>
                      )}
                      {link.includeTickets && (
                        <Badge tone="walk">{t('timeline.tickets')}</Badge>
                      )}
                      {link.createdByDisplayName && (
                        <Badge tone="neutral">
                          {t('sharing.createdByBadge', {
                            name: link.createdByDisplayName,
                          })}
                        </Badge>
                      )}
                    </>
                  }
                  expiresAt={link.expiresAt}
                  url={shareUrl}
                  copyAriaLabel={link.label}
                  revokeDisabled={revokeMutation.isPending}
                  onRequestRevoke={() => setPendingRevokeShare(link)}
                />
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingRevokeShare)}
        onOpenChange={(open) => {
          if (!open && !revokeMutation.isPending) setPendingRevokeShare(null);
        }}
        title={t('sharing.revoke')}
        description={t('sharing.confirmRevoke')}
        confirmLabel={t('sharing.revoke')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={revokeMutation.isPending}
        onConfirm={() => {
          if (pendingRevokeShare) {
            revokeMutation.mutate(pendingRevokeShare.id);
          }
        }}
      />
    </div>
  );
}

export function ShareDialog({
  tripId,
  tripTitle,
  open,
  onOpenChange,
  defaultTab = 'people',
  trip: providedTrip,
  members: providedMembers,
  isOwner: providedIsOwner,
  onChanged,
  onLeftTrip,
}: ShareDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const needsTripQuery =
    open &&
    !providedTrip &&
    (providedMembers === undefined || providedIsOwner === undefined);

  const tripQuery = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => api.trips.get(tripId),
    enabled: needsTripQuery,
  });

  const resolvedTrip = providedTrip ?? tripQuery.data;
  const resolvedTitle = tripTitle ?? resolvedTrip?.title;
  const resolvedMembers = providedMembers ?? resolvedTrip?.members ?? [];
  const resolvedIsOwner =
    providedIsOwner ?? (resolvedTrip ? resolvedTrip.role === 'Owner' : false);

  const [activeTab, setActiveTab] = useState<'people' | 'public'>(
    resolvedIsOwner ? defaultTab : 'people',
  );

  useEffect(() => {
    if (open) {
      setActiveTab(resolvedIsOwner ? defaultTab : 'people');
    }
  }, [open, defaultTab, resolvedIsOwner]);

  const effectiveTab: 'people' | 'public' = resolvedIsOwner ? activeTab : 'people';

  const handleChanged = () => {
    if (onChanged) {
      onChanged();
    } else {
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    }
  };

  const handleLeftTrip = () => {
    onOpenChange(false);
    onLeftTrip?.();
  };

  const peopleContent =
    !providedMembers && !providedTrip && tripQuery.isLoading ? (
      <div className="space-y-2.5">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    ) : !providedMembers && !providedTrip && tripQuery.isError ? (
      <Alert
        tone="danger"
        title={t('app.loadFailed')}
        description={errorMessage(tripQuery.error)}
        action={
          <Button size="sm" variant="secondary" onClick={() => tripQuery.refetch()}>
            {t('app.retry')}
          </Button>
        }
      />
    ) : (
      <PeopleSharePanel
        tripId={tripId}
        members={resolvedMembers}
        isOwner={resolvedIsOwner}
        enabled={open && effectiveTab === 'people'}
        onChanged={handleChanged}
        onLeftTrip={handleLeftTrip}
      />
    );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('sharing.title')}
      description={resolvedTitle}
      size="xl"
      sheetOnMobile
    >
      {resolvedIsOwner ? (
        <Tabs
          value={effectiveTab}
          onValueChange={(v) => setActiveTab(v as 'people' | 'public')}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="people">
              <Users className="h-3.5 w-3.5" />
              {t('sharing.tabPeople')}
            </TabsTrigger>
            <TabsTrigger value="public">
              <Link2 className="h-3.5 w-3.5" />
              {t('sharing.tabPublicLink')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="people" className="focus-visible:outline-none">
            {peopleContent}
          </TabsContent>

          <TabsContent value="public" className="focus-visible:outline-none">
            <PublicSharePanel
              tripId={tripId}
              tripTitle={resolvedTitle}
              trip={resolvedTrip}
              enabled={open && effectiveTab === 'public'}
            />
          </TabsContent>
        </Tabs>
      ) : (
        peopleContent
      )}
    </Dialog>
  );
}
