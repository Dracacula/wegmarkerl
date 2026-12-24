import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  QrCode,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AttachmentDto,
  SharedTripDto,
  TripDayDto,
  TripDetailDto,
} from '@/lib/types';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOfflineAttachmentUrl } from '@/lib/offline';
import { isAndroidApp } from '@/lib/androidApp';
import { openPdfInApp } from '@/components/androidApp/openAttachment';
import { copyToClipboard } from '@/lib/clipboard';
import { makeToastError } from '@/lib/formatters';
import { safeExternalUrl } from '@/lib/safeUrl';
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FieldLabel,
  IconButton,
  Input,
  InsetPanel,
  SectionLabel,
  SegmentedControl,
  buttonClass,
  useToast,
} from '@/components/ui';

export interface AttachmentRowProps {
  attachment?: AttachmentDto;
  title?: string;
  subtitle?: string;
  bookingCode?: string | null;
  shareToken?: string;
  readOnly?: boolean;
  onPreview?: (attachment: AttachmentDto) => void;
  onDelete?: (attachment: AttachmentDto) => void;
  deleting?: boolean;
  compact?: boolean;
}

export function AttachmentRow({
  attachment,
  title,
  subtitle,
  bookingCode,
  shareToken,
  readOnly = false,
  onPreview,
  onDelete,
  deleting = false,
  compact = false,
}: AttachmentRowProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();

  const effectiveTitle = attachment?.label || title || '';
  const effectiveCode = bookingCode ?? attachment?.bookingCode ?? null;
  const safeHref =
    attachment?.kind === 'Link' ? safeExternalUrl(attachment.externalUrl) : null;
  const fileUrl =
    attachment && attachment.kind !== 'Link'
      ? api.attachments.url(attachment.id, shareToken)
      : null;

  const handleCopyCode = async () => {
    if (!effectiveCode) return;
    const ok = await copyToClipboard(effectiveCode);
    if (ok) {
      pushToast({ title: t('app.copied') });
    } else {
      pushToast({ title: t('sharing.copyFailed'), tone: 'danger' });
    }
  };

  const renderIcon = () => {
    if (!attachment) return <QrCode className="h-4 w-4 text-[var(--route-primary)]" />;
    if (attachment.kind === 'TicketPdf') {
      return <FileText className="h-4 w-4 text-[var(--route-primary)]" />;
    }
    if (attachment.kind === 'Link') {
      return <Link2 className="h-4 w-4 text-[var(--route-primary)]" />;
    }
    return <ImageIcon className="h-4 w-4 text-[var(--route-primary)]" />;
  };

  const renderKindBadge = () => {
    if (!attachment || compact) return null;
    if (attachment.kind === 'TicketPdf') {
      return <Badge tone="primary">{t('tickets.kindPdf')}</Badge>;
    }
    if (attachment.kind === 'Link') {
      return <Badge tone="primary">{t('tickets.kindLink')}</Badge>;
    }
    return <Badge tone="primary">{t('tickets.kindImage')}</Badge>;
  };

  return (
    <div
      className={
        compact
          ? 'rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)] px-3 py-2.5 space-y-2'
          : 'atlas-card p-3.5 space-y-2.5'
      }
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="h-8 w-8 rounded-[var(--radius-control)] bg-[var(--route-primary-soft)] inline-flex items-center justify-center shrink-0 mt-0.5">
            {renderIcon()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                {effectiveTitle}
              </span>
              {renderKindBadge()}
            </div>
            {subtitle && (
              <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {attachment?.kind === 'Link' && safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass('secondary', 'sm')}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('tickets.openExternal')}
            </a>
          )}
          {attachment && attachment.kind !== 'Link' && onPreview && (
            <Button size="sm" variant="secondary" onClick={() => onPreview(attachment)}>
              {t('tickets.openPreview')}
            </Button>
          )}
          {attachment && attachment.kind !== 'Link' && !onPreview && fileUrl && (
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass('secondary', 'sm')}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('tickets.openPreview')}
            </a>
          )}
          {!readOnly && attachment && onDelete && (
            <IconButton
              variant="ghost"
              aria-label={t('app.delete')}
              disabled={deleting}
              className="text-[var(--danger-ink)]"
              onClick={() => onDelete(attachment)}
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      </div>

      {effectiveCode && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]">
          <code className="text-xs font-semibold font-numeric tracking-wide text-[var(--ink-primary)] truncate">
            {effectiveCode}
          </code>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-[var(--route-ink)] shrink-0"
            onClick={handleCopyCode}
          >
            <Copy className="h-3.5 w-3.5" />
            {t('tickets.copyCode')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function TicketPreviewDialog({
  attachment,
  shareToken,
  onClose,
}: {
  attachment: AttachmentDto | null;
  shareToken?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isPdf =
    attachment?.kind === 'TicketPdf' ||
    attachment?.contentType === 'application/pdf';
  const rawUrl = attachment ? api.attachments.url(attachment.id, shareToken) : null;
  const url = useOfflineAttachmentUrl(rawUrl) ?? '';
  const { pushToast } = useToast();
  const opensOutside = isPdf && isAndroidApp();

  useEffect(() => {
    if (!opensOutside || !attachment || !rawUrl) return;
    onClose();
    openPdfInApp(rawUrl, attachment.label).catch(() => pushToast({ title: t('app.loadFailed'), tone: 'danger' }));
  }, [opensOutside, attachment, rawUrl, onClose, pushToast, t]);

  return (
    <Dialog
      open={Boolean(attachment) && !opensOutside}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={attachment?.label ?? ''}
      maxWidthClass="sm:max-w-3xl"
    >
      {attachment && (
        <div className="space-y-3">
          {isPdf ? (
            <>
              <iframe
                src={url}
                title={attachment.label}
                className="w-full h-[65dvh] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-white"
              />
              <div className="flex justify-end">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass('secondary', 'sm')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t('tickets.openExternal')}
                </a>
              </div>
            </>
          ) : (
            <div className="atlas-image-frame bg-[var(--surface-inset)] flex items-center justify-center">
              <img
                src={url}
                alt={attachment.label}
                className="max-h-[70dvh] w-auto object-contain"
              />
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

export interface TicketsPanelProps {
  trip: TripDetailDto | SharedTripDto;
  selectedDayId?: string | null;
  readOnly?: boolean;
  shareToken?: string;
  activeDay?: TripDayDto;
  showHeader?: boolean;
  onUploadTripTicket?: (params: {
    file: File;
    label: string;
    bookingCode?: string;
  }) => Promise<void>;
  onDeleteAttachment?: (attachmentId: string) => Promise<void>;
}

interface TicketEntry {
  id: string;
  sourceTitle: string;
  dayId: string | null;
  bookingCode: string | null;
  attachment?: AttachmentDto;
}

export function TicketsPanel({
  trip,
  selectedDayId,
  activeDay,
  readOnly = false,
  shareToken,
  onUploadTripTicket,
  onDeleteAttachment,
}: TicketsPanelProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const toastError = makeToastError(pushToast);

  const tripId = 'id' in trip ? trip.id : trip.tripId;
  const resolvedDay = useMemo(() => {
    if (selectedDayId) {
      return trip.days.find((d) => d.id === selectedDayId) ?? activeDay;
    }
    return activeDay;
  }, [trip.days, selectedDayId, activeDay]);

  const [scope, setScope] = useState<'all' | 'day'>('all');
  const [previewAtt, setPreviewAtt] = useState<AttachmentDto | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AttachmentDto | null>(null);

  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadCode, setUploadCode] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const effectiveScope = resolvedDay ? scope : 'all';

  const refreshTrip = () => {
    queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    void invalidateAtlas(queryClient);
  };

  const uploadFileMutation = useMutation({
    mutationFn: async (params: { file: File; label: string; bookingCode?: string }) => {
      if (onUploadTripTicket) {
        await onUploadTripTicket(params);
        return;
      }
      const isPdf =
        params.file.type === 'application/pdf' ||
        params.file.name.toLowerCase().endsWith('.pdf');
      await api.attachments.upload(tripId, {
        ownerType: 'Trip',
        ownerId: tripId,
        kind: isPdf ? 'TicketPdf' : 'TicketImage',
        label: params.label,
        bookingCode: params.bookingCode,
        file: params.file,
        fileName: params.file.name,
      });
      refreshTrip();
    },
    onSuccess: () => {
      setUploadLabel('');
      setUploadCode('');
    },
    onError: toastError,
  });

  const addLinkMutation = useMutation({
    mutationFn: async (params: { url: string; label: string; bookingCode?: string }) => {
      await api.attachments.upload(tripId, {
        ownerType: 'Trip',
        ownerId: tripId,
        kind: 'Link',
        label: params.label,
        bookingCode: params.bookingCode,
        externalUrl: params.url,
      });
      refreshTrip();
    },
    onSuccess: () => {
      setUploadLabel('');
      setUploadCode('');
      setLinkUrl('');
      setLinkOpen(false);
    },
    onError: toastError,
  });

  const deleteMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      if (onDeleteAttachment) {
        await onDeleteAttachment(attachmentId);
        return;
      }
      await api.attachments.delete(tripId, attachmentId);
      refreshTrip();
    },
    onSuccess: () => {
      setPendingDelete(null);
    },
    onError: toastError,
  });

  const entries = useMemo<TicketEntry[]>(() => {
    const list: TicketEntry[] = [];

    for (const att of trip.attachments) {
      if (att.kind === 'TicketPdf' || att.kind === 'TicketImage' || att.kind === 'Link') {
        list.push({
          id: `att-${att.id}`,
          sourceTitle: trip.title,
          dayId: null,
          bookingCode: att.bookingCode,
          attachment: att,
        });
      }
    }

    for (const day of trip.days) {
      for (const stop of day.stops) {
        const stopTickets = stop.attachments.filter(
          (a) => a.kind === 'TicketPdf' || a.kind === 'TicketImage' || a.kind === 'Link'
        );
        if (stopTickets.length > 0) {
          for (const att of stopTickets) {
            list.push({
              id: `att-${att.id}`,
              sourceTitle: stop.title,
              dayId: day.id,
              bookingCode: att.bookingCode || stop.bookingRef,
              attachment: att,
            });
          }
        } else if (stop.bookingRef) {
          list.push({
            id: `stop-ref-${stop.id}`,
            sourceTitle: stop.title,
            dayId: day.id,
            bookingCode: stop.bookingRef,
          });
        }
      }

      for (const leg of day.legs) {
        if (leg.bookingRef) {
          list.push({
            id: `leg-ref-${leg.id}`,
            sourceTitle:
              [leg.carrier, leg.lineOrFlightNumber].filter(Boolean).join(' ') || leg.mode,
            dayId: day.id,
            bookingCode: leg.bookingRef,
          });
        }
      }
    }

    return list;
  }, [trip]);

  const filtered = useMemo(() => {
    if (effectiveScope === 'all' || !resolvedDay) return entries;
    return entries.filter((e) => e.dayId === resolvedDay.id || e.dayId === null);
  }, [entries, effectiveScope, resolvedDay]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    uploadFileMutation.mutate({
      file,
      label: uploadLabel.trim() || file.name,
      bookingCode: uploadCode.trim() || undefined,
    });
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = linkUrl.trim();
    if (!url) return;
    addLinkMutation.mutate({
      url,
      label: uploadLabel.trim() || url,
      bookingCode: uploadCode.trim() || undefined,
    });
  };

  return (
    <>
      <div className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-[calc(1.5rem+var(--chrome-bottom))] space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-[var(--ink-primary)] truncate">
                {t('tickets.title')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                {resolvedDay && effectiveScope === 'day' ? resolvedDay.title : trip.title}
              </p>
            </div>
            {resolvedDay && (
              <SegmentedControl
                value={effectiveScope}
                onValueChange={setScope}
                ariaLabel={t('tickets.title')}
                options={[
                  { value: 'all', label: t('tickets.allDays') },
                  {
                    value: 'day',
                    label: t('tickets.activeDay'),
                    title: resolvedDay.title,
                  },
                ]}
              />
            )}
          </div>

          {!readOnly && (
            <InsetPanel className="space-y-3 p-4">
              <SectionLabel>{t('tickets.uploadTripTicket')}</SectionLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel htmlFor="ticket-label" hint={t('app.optional')}>
                    {t('tickets.ticketLabel')}
                  </FieldLabel>
                  <Input
                    id="ticket-label"
                    value={uploadLabel}
                    onChange={(e) => setUploadLabel(e.target.value)}
                    placeholder={t('tickets.labelPlaceholder')}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ticket-code" hint={t('app.optional')}>
                    {t('tickets.bookingCode')}
                  </FieldLabel>
                  <Input
                    id="ticket-code"
                    className="font-numeric"
                    value={uploadCode}
                    onChange={(e) => setUploadCode(e.target.value)}
                    placeholder={t('tickets.codePlaceholder')}
                  />
                </div>
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/*"
                className="hidden"
                onChange={handleFilePick}
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  loading={uploadFileMutation.isPending}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadFileMutation.isPending
                    ? t('app.saving')
                    : t('stopDetail.uploadTicket')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setLinkOpen((v) => !v)}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {t('stopDetail.addLink')}
                </Button>
              </div>

              {linkOpen && (
                <form
                  onSubmit={handleAddLink}
                  className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-stretch sm:items-end gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <FieldLabel htmlFor="ticket-link-url">
                      {t('stopDetail.linkUrl')}
                    </FieldLabel>
                    <Input
                      id="ticket-link-url"
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setLinkOpen(false);
                        setLinkUrl('');
                      }}
                    >
                      {t('app.cancel')}
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      loading={addLinkMutation.isPending}
                      disabled={!linkUrl.trim()}
                    >
                      {t('app.add')}
                    </Button>
                  </div>
                </form>
              )}
            </InsetPanel>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              icon={<QrCode className="h-6 w-6" />}
              title={t('tickets.empty')}
              action={
                !readOnly ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t('stopDetail.uploadTicket')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((entry) => (
                <AttachmentRow
                  key={entry.id}
                  attachment={entry.attachment}
                  title={entry.attachment ? entry.attachment.label : entry.sourceTitle}
                  subtitle={entry.attachment ? entry.sourceTitle : undefined}
                  bookingCode={entry.bookingCode}
                  shareToken={shareToken}
                  readOnly={readOnly}
                  onPreview={setPreviewAtt}
                  onDelete={setPendingDelete}
                  deleting={
                    deleteMutation.isPending &&
                    pendingDelete?.id === entry.attachment?.id
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <TicketPreviewDialog
        attachment={previewAtt}
        shareToken={shareToken}
        onClose={() => setPreviewAtt(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setPendingDelete(null);
        }}
        title={t('app.delete')}
        description={pendingDelete?.label}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (pendingDelete) {
            deleteMutation.mutate(pendingDelete.id);
          }
        }}
      />
    </>
  );
}
