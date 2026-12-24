import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link2 } from 'lucide-react';
import type { ShareLinkDto, TripDetailDto } from '@/lib/types';
import { api } from '@/lib/api';
import { Button, ConfirmDialog, FieldLabel, Input } from '@/components/ui';
import { ActiveShareLinks } from './ActiveShareLinks';
import { ShareIncludeOptions, ShareScopePicker } from './ShareScopeFields';
import { useShareToasts } from './peopleSharing';
import { buildShareRequest, hasScopeSelection } from './shareRules';
import { useShareForm } from './useShareForm';
import { SHARE_LINK_LABEL_MAX_CHARS } from '@/lib/shareLimits';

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
  const { pushToast, toastError } = useShareToasts();
  const queryClient = useQueryClient();
  const form = useShareForm();
  const { label, expiresAt } = form.values;
  const [pendingRevokeShare, setPendingRevokeShare] = useState<ShareLinkDto | null>(null);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const days = trip?.days ?? [];

  const sharesQuery = useQuery({
    queryKey: ['trip-shares', tripId],
    queryFn: () => api.shares.list(tripId),
    enabled,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.shares.create(
        tripId,
        buildShareRequest(
          form.values,
          trip?.title || tripTitle || t('sharing.tabPublicLink')
        )
      ),
    onSuccess: (created) => {
      queryClient.setQueryData<ShareLinkDto[]>(['trip-shares', tripId], (prev) => [
        created,
        ...(prev ?? []).filter((s) => s.id !== created.id),
      ]);
      queryClient.invalidateQueries({ queryKey: ['trip-shares', tripId] });
      form.reset();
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
            maxLength={SHARE_LINK_LABEL_MAX_CHARS}
            value={label}
            onChange={(e) => form.setLabel(e.target.value)}
            placeholder={t('sharing.shareLabelPlaceholder')}
          />
        </div>


        <ShareScopePicker form={form} days={days} />

        <ShareIncludeOptions form={form} />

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
              onChange={(e) => form.setExpiresAt(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            className="shrink-0 justify-center"
            loading={createMutation.isPending}
            disabled={!hasScopeSelection(form.values)}
          >
            <Link2 className="h-4 w-4" />
            {t('sharing.createShare')}
          </Button>
        </div>
      </form>

      <ActiveShareLinks
        query={sharesQuery}
        revokeDisabled={revokeMutation.isPending}
        onRequestRevoke={setPendingRevokeShare}
      />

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
