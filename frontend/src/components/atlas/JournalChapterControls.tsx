import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Link2,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  CopyField,
  FieldLabel,
  Input,
  Popover,
  SegmentedControl,
  Skeleton,
  Switch,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import type { JournalTripDto, ShareLinkDto } from '@/lib/types';
import type { JournalConflictState } from './useJournal';

/* ============================================================================
 * Editor Opt-In Banner
 * ========================================================================== */

export interface JournalEditorOptInBannerProps {
  trip: JournalTripDto;
  busy?: boolean;
  onChooseMembership: (tripId: string, useShared: boolean) => Promise<void>;
}

export function JournalEditorOptInBanner({
  trip,
  busy = false,
  onChooseMembership,
}: JournalEditorOptInBannerProps) {
  const { t } = useTranslation();

  if (
    !trip.sharedJournalEnabled ||
    trip.role !== 'Editor' ||
    trip.useSharedJournal !== null
  ) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={t('atlas.journal.optInBannerTitle')}
      data-testid="journal-editor-optin-banner"
      className="journal-toolbox-surface rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Users
          className="h-4 w-4 text-[var(--route-ink)] shrink-0"
          aria-hidden="true"
        />
        <p className="text-[var(--ink-primary)] leading-snug">
          {trip.ownerDisplayName
            ? t('atlas.journal.optInBannerBodyNamed', {
                owner: trip.ownerDisplayName,
              })
            : t('atlas.journal.optInBannerBody')}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={() => void onChooseMembership(trip.tripId, true)}
        >
          {t('atlas.journal.joinSharedChapter')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void onChooseMembership(trip.tripId, false)}
        >
          {t('atlas.journal.keepMyOwn')}
        </Button>
      </div>
    </div>
  );
}

/* ============================================================================
 * Optimistic Concurrency Conflict Banner (409)
 * ========================================================================== */

export interface JournalConflictBannerProps {
  conflict: JournalConflictState;
  onLoadLatest: () => void;
  onOverwrite: () => void;
}

export function JournalConflictBanner({
  conflict,
  onLoadLatest,
  onOverwrite,
}: JournalConflictBannerProps) {
  const { t } = useTranslation();
  const editorName =
    conflict.latestChapter.updatedByDisplayName ||
    t('atlas.journal.conflictUnknownEditor');

  return (
    <div
      role="alert"
      data-testid="journal-conflict-banner"
      className="rounded-xl border border-[var(--journal-handle-brass)] bg-[var(--walk-accent-soft)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0 text-[var(--ink-primary)]">
        <AlertTriangle
          className="h-4 w-4 text-[var(--walk-ink)] shrink-0"
          aria-hidden="true"
        />
        <span>
          {t('atlas.journal.conflictBannerText', { name: editorName })}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={onLoadLatest}
        >
          {t('atlas.journal.conflictLoadLatest')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onOverwrite}
        >
          {t('atlas.journal.conflictOverwrite')}
        </Button>
      </div>
    </div>
  );
}

/* ============================================================================
 * Chapter Settings & Public Journal Share Popover
 * ========================================================================== */

export interface JournalChapterSettingsPopoverProps {
  trip: JournalTripDto;
  onUpdateSettings: (tripId: string, sharedJournalEnabled: boolean) => Promise<void>;
  onChooseMembership: (tripId: string, useShared: boolean) => Promise<void>;
}

export function JournalChapterSettingsPopover({
  trip,
  onUpdateSettings,
  onChooseMembership,
}: JournalChapterSettingsPopoverProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [mutatingMode, setMutatingMode] = useState(false);
  const [label, setLabel] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const isOwner = trip.role === 'Owner';
  const isEditor = trip.role === 'Editor';
  const isSharedChapter = Boolean(trip.activeChapter?.isShared);
  const canManageJournalShares =
    isOwner || (isEditor && !isSharedChapter);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const sharesQueryKey = useMemo(
    () => ['journal-shares', trip.tripId] as const,
    [trip.tripId]
  );

  const sharesQuery = useQuery({
    queryKey: sharesQueryKey,
    queryFn: () => api.shares.listJournal(trip.tripId),
    enabled: open && canManageJournalShares,
  });

  const createShareMutation = useMutation({
    mutationFn: () =>
      api.shares.createJournal(trip.tripId, {
        label: label.trim() || `${trip.title} — ${t('atlas.journal.title')}`,
        expiresAt: expiresAt
          ? new Date(`${expiresAt}T23:59:59Z`).toISOString()
          : null,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<ShareLinkDto[]>(sharesQueryKey, (prev) => [
        created,
        ...(prev ?? []).filter((s) => s.id !== created.id),
      ]);
      void queryClient.invalidateQueries({ queryKey: sharesQueryKey });
      setLabel('');
      setExpiresAt('');
      pushToast({ title: t('sharing.shareCreated') });
    },
    onError: () => {
      pushToast({
        title: t('atlas.journal.shareCreateError'),
        tone: 'danger',
      });
    },
  });

  const revokeShareMutation = useMutation({
    mutationFn: (shareId: string) =>
      api.shares.revokeJournal(trip.tripId, shareId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sharesQueryKey });
      pushToast({ title: t('sharing.shareRevoked') });
    },
    onError: () => {
      pushToast({
        title: t('atlas.journal.shareRevokeError'),
        tone: 'danger',
      });
    },
  });

  const showControlButton =
    isOwner || (isEditor && (trip.sharedJournalEnabled || canManageJournalShares));
  if (!showControlButton) return null;

  const editorModeValue: 'shared' | 'personal' =
    trip.useSharedJournal === true ? 'shared' : 'personal';

  const buildShareUrl = (token: string) =>
    `${window.location.origin}/s/${token}`;

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      className="w-80 max-w-[calc(100vw-2rem)] max-h-[75dvh] overflow-y-auto overscroll-contain atlas-scroll p-3.5 space-y-3.5"
      trigger={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={t('atlas.journal.chapterSettingsAria')}
          className="h-8 rounded-full px-2.5 text-xs gap-1.5"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{t('atlas.journal.shareButton')}</span>
        </Button>
      }
    >
      {/* Collaboration mode */}
      {isOwner && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                {t('atlas.journal.sharedJournalToggle')}
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
                {t('atlas.journal.sharedJournalHint')}
              </p>
            </div>
            <Switch
              checked={Boolean(trip.sharedJournalEnabled)}
              disabled={mutatingMode}
              aria-label={t('atlas.journal.sharedJournalToggle')}
              onCheckedChange={async (checked) => {
                setMutatingMode(true);
                try {
                  await onUpdateSettings(trip.tripId, checked);
                } finally {
                  setMutatingMode(false);
                }
              }}
            />
          </div>
        </div>
      )}

      {isEditor && trip.sharedJournalEnabled && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--ink-primary)]">
            {t('atlas.journal.chapterModeLabel')}
          </div>
          <SegmentedControl<'shared' | 'personal'>
            value={editorModeValue}
            onValueChange={async (next) => {
              if (mutatingMode) return;
              setMutatingMode(true);
              try {
                await onChooseMembership(trip.tripId, next === 'shared');
              } finally {
                setMutatingMode(false);
              }
            }}
            ariaLabel={t('atlas.journal.chapterModeLabel')}
            options={[
              { value: 'shared', label: t('atlas.journal.modeShared') },
              { value: 'personal', label: t('atlas.journal.modePersonal') },
            ]}
          />
        </div>
      )}

      {/* Share journal public links */}
      {canManageJournalShares && (
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                {t('atlas.journal.shareSectionTitle')}
              </span>
              <Badge tone="primary">
                {isSharedChapter
                  ? t('atlas.journal.modeShared')
                  : t('atlas.journal.modePersonal')}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
              {t('atlas.journal.shareSectionHint')}
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createShareMutation.mutate();
            }}
            className="space-y-2"
          >
            <div>
              <FieldLabel htmlFor={`journal-share-label-${trip.tripId}`}>
                {t('sharing.shareLabel')}
              </FieldLabel>
              <Input
                id={`journal-share-label-${trip.tripId}`}
                maxLength={200}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t('atlas.journal.shareLabelPlaceholder')}
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <FieldLabel
                  htmlFor={`journal-share-expiry-${trip.tripId}`}
                  hint={t('app.optional')}
                >
                  {t('sharing.expiresAt')}
                </FieldLabel>
                <Input
                  id={`journal-share-expiry-${trip.tripId}`}
                  type="date"
                  min={todayIso}
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={createShareMutation.isPending}
                className="shrink-0"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('atlas.journal.createJournalLink')}</span>
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            {sharesQuery.isLoading ? (
              <Skeleton className="h-14 w-full" />
            ) : !sharesQuery.data || sharesQuery.data.length === 0 ? (
              <p className="text-[11px] text-[var(--ink-muted)]">
                {t('atlas.journal.noJournalShareLinks')}
              </p>
            ) : (
              sharesQuery.data.map((link) => {
                const url = buildShareUrl(link.token);
                return (
                  <div
                    key={link.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                        {link.label}
                      </span>
                      <button
                        type="button"
                        aria-label={t('sharing.revoke')}
                        disabled={revokeShareMutation.isPending}
                        onClick={() => revokeShareMutation.mutate(link.id)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <CopyField
                      value={url}
                      ariaLabel={link.label}
                      openHref={url}
                      openLabel={t('sharing.openLink')}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}
