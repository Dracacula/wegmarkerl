import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AttachmentDto,
  CategoryDto,
  DistanceUnit,
  StopWeatherDto,
  TemperatureUnit,
  TripStopDto,
  UpdateStopRequest,
} from '@/lib/types';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import { useOfflineAttachmentUrl } from '@/lib/offline';
import { makeToastError } from '@/lib/formatters';
import {
  formatClockMinutes,
  isOvernightRange,
  MAX_OPENING_HOURS_WINDOWS,
  parseClockMinutes,
  parseOpeningHours,
  type OpeningHoursWindow,
} from '@/lib/schedule';
import { safeExternalUrl } from '@/lib/safeUrl';
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_ICON_OPTIONS,
  getCategoryIcon,
  getCategoryLabel,
  getContrastInk,
  getReadableCategoryColor,
} from '@/lib/categories';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  ConfirmDialog,
  Dialog,
  Drawer,
  FieldLabel,
  IconButton,
  Input,
  InsetPanel,
  SectionLabel,
  Switch,
  Textarea,
  useToast,
} from '@/components/ui';
import { AttachmentPhoto } from '@/components/media/AttachmentPhoto';
import { ImageEditorModal } from '@/components/media/ImageEditorModal';
import { AttachmentRow, TicketPreviewDialog } from '@/components/tickets/TicketsPanel';
import { StopWeatherDetail } from '@/components/weather/WeatherWidgets';

export interface StopDetailDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  stop: TripStopDto | null;
  categories: CategoryDto[];
  readOnly?: boolean;
  shareToken?: string;
  weather?: StopWeatherDto;
  weatherFetchedAt?: string | null;
  tempUnit?: TemperatureUnit;
  distanceUnit?: DistanceUnit;
  onSaveStop: (stopId: string, body: UpdateStopRequest) => Promise<void>;
  onDeleteStop?: (stop: TripStopDto) => void | Promise<void>;
  onPickLocation?: (stop: TripStopDto) => void;
  onCreateCategory?: (body: {
    name: string;
    icon: string;
    colorHex: string;
  }) => Promise<CategoryDto>;
  onUploadAttachment?: (params: {
    stopId: string;
    kind: 'Image' | 'TicketPdf' | 'TicketImage' | 'Link';
    label: string;
    bookingCode?: string;
    file?: Blob | File;
    fileName?: string;
    externalUrl?: string;
  }) => Promise<void>;
  onDeleteAttachment?: (attachmentId: string) => Promise<void>;
}

interface StopMetadata {
  checkIn?: string;
  checkOut?: string;
  venueOrSeat?: string;
  openingHours?: OpeningHoursWindow[];
  [key: string]: unknown;
}

function parseMeta(json: string | null | undefined): StopMetadata {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as StopMetadata;
  } catch {
    return {};
  }
}

function normalizeOpeningHoursRows(rows: OpeningHoursWindow[]): OpeningHoursWindow[] {
  const result: OpeningHoursWindow[] = [];
  for (const row of rows) {
    const fromMin = parseClockMinutes(row.from);
    const toMin = parseClockMinutes(row.to);
    if (fromMin === null || toMin === null || fromMin === toMin) continue;
    result.push({
      from: formatClockMinutes(fromMin),
      to: formatClockMinutes(toMin),
    });
    if (result.length >= MAX_OPENING_HOURS_WINDOWS) break;
  }
  return result;
}

function isBookingCategory(cat: CategoryDto | undefined): boolean {
  if (!cat) return false;
  const key = (cat.translationKey ?? '').toLowerCase();
  const icon = (cat.icon ?? '').toLowerCase();
  return (
    key.includes('hotel') ||
    key.includes('event') ||
    icon === 'bed' ||
    icon === 'calendar'
  );
}

export function StopDetailDrawer({
  open,
  onOpenChange,
  tripId,
  stop,
  categories,
  readOnly = false,
  shareToken,
  weather,
  weatherFetchedAt,
  tempUnit = 'c',
  distanceUnit = 'km',
  onSaveStop,
  onDeleteStop,
  onPickLocation,
  onCreateCategory,
  onUploadAttachment,
  onDeleteAttachment,
}: StopDetailDrawerProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const toastError = makeToastError(pushToast);

  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [isTimeFixed, setIsTimeFixed] = useState(false);
  const [openingHours, setOpeningHours] = useState<OpeningHoursWindow[]>([]);
  const [openingHoursOpen, setOpeningHoursOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [bookingRef, setBookingRef] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [venueOrSeat, setVenueOrSeat] = useState('');
  const [notes, setNotes] = useState('');
  const [isPrivateNotes, setIsPrivateNotes] = useState(false);

  const [bookingOpen, setBookingOpen] = useState(false);
  const [coordsOpen, setCoordsOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deletingStop, setDeletingStop] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [uploadingTicket, setUploadingTicket] = useState(false);
  const [addingLink, setAddingLink] = useState(false);
  const [deletingAttachment, setDeletingAttachment] = useState(false);

  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [deleteStopConfirmOpen, setDeleteStopConfirmOpen] = useState(false);
  const [pendingDeleteAtt, setPendingDeleteAtt] = useState<AttachmentDto | null>(null);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('map-pin');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_PRESETS[0]);

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const [editorFile, setEditorFile] = useState<File | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; label: string } | null>(
    null
  );
  const [previewTicket, setPreviewTicket] = useState<AttachmentDto | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const ticketInputRef = useRef<HTMLInputElement>(null);

  const baseMeta = useMemo(() => parseMeta(stop?.metadataJson), [stop?.metadataJson]);
  const baseOpeningHours = useMemo(
    () => parseOpeningHours(stop?.metadataJson),
    [stop?.metadataJson]
  );
  const normalizedOpeningHours = useMemo(
    () => normalizeOpeningHoursRows(openingHours),
    [openingHours]
  );
  const wasOpenRef = useRef(false);
  const lastStopIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !stop) {
      wasOpenRef.current = false;
      lastStopIdRef.current = null;
      return;
    }

    const isOpening = !wasOpenRef.current;
    const isStopChanged = lastStopIdRef.current !== stop.id;
    wasOpenRef.current = true;
    lastStopIdRef.current = stop.id;

    if (!isOpening && !isStopChanged) return;

    const meta = parseMeta(stop.metadataJson);
    const parsedOpeningHours = parseOpeningHours(stop.metadataJson);
    setTitle(stop.title);
    setCategoryId(stop.categoryId ?? '');
    setStartTime(stop.startTime ? stop.startTime.slice(0, 5) : '');
    setEndTime(stop.endTime ? stop.endTime.slice(0, 5) : '');
    setIsTimeFixed(Boolean(stop.startTime && stop.isTimeFixed));
    setOpeningHours(parsedOpeningHours);
    setOpeningHoursOpen(parsedOpeningHours.length > 0);
    setAddress(stop.address ?? '');
    setLatitude(stop.latitude != null ? String(stop.latitude) : '');
    setLongitude(stop.longitude != null ? String(stop.longitude) : '');
    setWebsiteUrl(stop.websiteUrl ?? '');
    setBookingRef(stop.bookingRef ?? '');
    setCheckIn(meta.checkIn ?? '');
    setCheckOut(meta.checkOut ?? '');
    setVenueOrSeat(meta.venueOrSeat ?? '');
    setNotes(stop.notes ?? '');
    setIsPrivateNotes(stop.isPrivateNotes);

    const cat = categories.find((c) => c.id === stop.categoryId);
    const hasBookingData = Boolean(
      stop.websiteUrl ||
        stop.bookingRef ||
        meta.checkIn ||
        meta.checkOut ||
        meta.venueOrSeat
    );
    setBookingOpen(isBookingCategory(cat) || hasBookingData);
    setCoordsOpen(false);
    setNewCatOpen(false);
    setLinkOpen(false);
    setDiscardConfirmOpen(false);
    setDeleteStopConfirmOpen(false);
    setPendingDeleteAtt(null);
  }, [open, stop, categories]);

  const previewPhotoUrl = useOfflineAttachmentUrl(
    previewPhoto ? api.attachments.url(previewPhoto.id, shareToken) : null
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categories, categoryId]
  );

  const isDirty = useMemo(() => {
    if (!stop) return false;
    const openingHoursDirty =
      normalizedOpeningHours.length !== baseOpeningHours.length ||
      normalizedOpeningHours.some(
        (w, i) =>
          w.from !== baseOpeningHours[i].from || w.to !== baseOpeningHours[i].to
      );
    return (
      title !== stop.title ||
      categoryId !== (stop.categoryId ?? '') ||
      startTime !== (stop.startTime ? stop.startTime.slice(0, 5) : '') ||
      endTime !== (stop.endTime ? stop.endTime.slice(0, 5) : '') ||
      isTimeFixed !== Boolean(stop.startTime && stop.isTimeFixed) ||
      openingHoursDirty ||
      address !== (stop.address ?? '') ||
      latitude !== (stop.latitude != null ? String(stop.latitude) : '') ||
      longitude !== (stop.longitude != null ? String(stop.longitude) : '') ||
      websiteUrl !== (stop.websiteUrl ?? '') ||
      bookingRef !== (stop.bookingRef ?? '') ||
      checkIn !== (baseMeta.checkIn ?? '') ||
      checkOut !== (baseMeta.checkOut ?? '') ||
      venueOrSeat !== (baseMeta.venueOrSeat ?? '') ||
      notes !== (stop.notes ?? '') ||
      isPrivateNotes !== stop.isPrivateNotes
    );
  }, [
    stop,
    baseMeta,
    baseOpeningHours,
    normalizedOpeningHours,
    title,
    categoryId,
    startTime,
    endTime,
    isTimeFixed,
    address,
    latitude,
    longitude,
    websiteUrl,
    bookingRef,
    checkIn,
    checkOut,
    venueOrSeat,
    notes,
    isPrivateNotes,
  ]);

  if (!stop) return null;

  const CategoryIcon = getCategoryIcon(selectedCategory?.icon);
  const categoryColor = selectedCategory?.colorHex ?? (isDark ? '#3DAE8B' : '#1B5E4B');
  const categoryInk = getContrastInk(categoryColor, isDark ? '#0E1419' : '#FFFFFF');

  const handleDrawerOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !readOnly && isDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleSelectCategory = (cat: CategoryDto) => {
    const nextId = cat.id === categoryId ? '' : cat.id;
    setCategoryId(nextId);
    if (nextId && isBookingCategory(cat)) {
      setBookingOpen(true);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (readOnly || !isDirty || saving) return;
    setSaving(true);
    try {
      const meta: StopMetadata = { ...baseMeta };
      delete meta.checkIn;
      delete meta.checkOut;
      delete meta.venueOrSeat;
      delete meta.openingHours;
      if (checkIn.trim()) meta.checkIn = checkIn.trim();
      if (checkOut.trim()) meta.checkOut = checkOut.trim();
      if (venueOrSeat.trim()) meta.venueOrSeat = venueOrSeat.trim();
      if (normalizedOpeningHours.length > 0) meta.openingHours = normalizedOpeningHours;
      const metadataJson = Object.keys(meta).length > 0 ? JSON.stringify(meta) : null;

      await onSaveStop(stop.id, {
        title: title.trim() || stop.title,
        categoryId: categoryId || null,
        startTime: startTime || null,
        endTime: endTime || null,
        isTimeFixed: Boolean(startTime) && isTimeFixed,
        address: address.trim() || null,
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        websiteUrl: websiteUrl.trim() || null,
        bookingRef: bookingRef.trim() || null,
        metadataJson,
        notes: notes.trim() || null,
        isPrivateNotes,
      });
      pushToast({ title: t('stopDetail.saved') });
      onOpenChange(false);
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStop = async () => {
    if (readOnly || deletingStop) return;
    if (onDeleteStop) {
      setDeletingStop(true);
      try {
        await Promise.resolve(onDeleteStop(stop));
        onOpenChange(false);
      } catch (err) {
        toastError(err);
      } finally {
        setDeletingStop(false);
      }
      return;
    }
    setDeleteStopConfirmOpen(true);
  };

  const handleConfirmFallbackDeleteStop = async () => {
    setDeletingStop(true);
    try {
      await api.stops.delete(tripId, stop.id);
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      setDeleteStopConfirmOpen(false);
      onOpenChange(false);
    } catch (err) {
      toastError(err);
    } finally {
      setDeletingStop(false);
    }
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim() || !onCreateCategory || creatingCategory) return;
    setCreatingCategory(true);
    try {
      const created = await onCreateCategory({
        name: newCatName.trim(),
        icon: newCatIcon,
        colorHex: newCatColor,
      });
      setCategoryId(created.id);
      if (isBookingCategory(created)) {
        setBookingOpen(true);
      }
      setNewCatName('');
      setNewCatOpen(false);
    } catch (err) {
      toastError(err);
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleTicketUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadAttachment) return;
    setUploadingTicket(true);
    try {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      await onUploadAttachment({
        stopId: stop.id,
        kind: isPdf ? 'TicketPdf' : 'TicketImage',
        label: file.name,
        bookingCode: bookingRef.trim() || undefined,
        file,
        fileName: file.name,
      });
    } catch (err) {
      toastError(err);
    } finally {
      setUploadingTicket(false);
    }
  };

  const handleAddLink = async () => {
    if (!linkUrl.trim() || !onUploadAttachment || addingLink) return;
    setAddingLink(true);
    try {
      await onUploadAttachment({
        stopId: stop.id,
        kind: 'Link',
        label: linkLabel.trim() || linkUrl.trim(),
        externalUrl: linkUrl.trim(),
      });
      setLinkLabel('');
      setLinkUrl('');
      setLinkOpen(false);
    } catch (err) {
      toastError(err);
    } finally {
      setAddingLink(false);
    }
  };

  const handleConfirmDeleteAttachment = async () => {
    if (!pendingDeleteAtt || !onDeleteAttachment || deletingAttachment) return;
    setDeletingAttachment(true);
    try {
      await onDeleteAttachment(pendingDeleteAtt.id);
      setPendingDeleteAtt(null);
    } catch (err) {
      toastError(err);
    } finally {
      setDeletingAttachment(false);
    }
  };

  const photos = stop.attachments.filter((a) => a.kind === 'Image');
  const tickets = stop.attachments.filter((a) => a.kind !== 'Image');
  const safeWebsiteHref = safeExternalUrl(websiteUrl);

  const footer = !readOnly ? (
    <>
      <Button
        size="sm"
        variant="ghost"
        loading={deletingStop}
        className="coarse:h-11 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] -ms-2"
        onClick={handleDeleteStop}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {t('stopDetail.deleteStop')}
      </Button>
      <div className="flex items-center gap-2 ms-auto">
        <Button
          size="sm"
          variant="ghost"
          className="coarse:h-11"
          disabled={saving}
          onClick={() => handleDrawerOpenChange(false)}
        >
          {t('app.cancel')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          className="coarse:h-11 coarse:px-4"
          disabled={!isDirty}
          loading={saving}
          onClick={() => handleSave()}
        >
          {saving ? t('app.saving') : t('app.save')}
        </Button>
      </div>
    </>
  ) : undefined;

  return (
    <>
      <Drawer
        open={open}
        onOpenChange={handleDrawerOpenChange}
        title={t('stopDetail.title')}
        widthClass="sm:max-w-[480px]"
        footer={footer}
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="flex items-center gap-3">
            <span
              className="h-9 w-9 rounded-full inline-flex items-center justify-center shrink-0 shadow-xs"
              style={{ backgroundColor: categoryColor, color: categoryInk }}
              aria-hidden="true"
            >
              <CategoryIcon className="h-4 w-4" />
            </span>
            {readOnly ? (
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-[var(--ink-primary)] leading-snug break-words">
                  {stop.title}
                </h2>
                {selectedCategory && (
                  <Badge tone="neutral" className="mt-1">
                    {getCategoryLabel(selectedCategory, t)}
                  </Badge>
                )}
              </div>
            ) : (
              <input
                id="stop-title"
                aria-label={t('stopDetail.name')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('stopDetail.name')}
                className="flex-1 min-w-0 h-11 px-3 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-input)] text-lg font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:bg-[var(--surface)] focus:border-[var(--route-primary)] focus:shadow-[0_0_0_3px_var(--focus-ring)] focus:outline-none transition-colors"
              />
            )}
          </div>

          {!readOnly && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <SectionLabel>{t('stopDetail.category')}</SectionLabel>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const Icon = getCategoryIcon(cat.icon);
                  const selected = cat.id === categoryId;
                  return (
                    <Chip
                      key={cat.id}
                      selected={selected}
                      onClick={() => handleSelectCategory(cat)}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: getReadableCategoryColor(cat.colorHex, isDark) }}
                        aria-hidden="true"
                      />
                      <Icon className="h-3 w-3 shrink-0" />
                      {getCategoryLabel(cat, t)}
                    </Chip>
                  );
                })}
                {onCreateCategory && (
                  <Chip
                    selected={newCatOpen}
                    onClick={() => setNewCatOpen((v) => !v)}
                    className="border border-dashed border-[var(--border-strong)]"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    {t('categories.newCategory')}
                  </Chip>
                )}
              </div>

              {newCatOpen && (
                <InsetPanel className="space-y-3 mt-2">
                  <Input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={t('categories.categoryName')}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_ICON_OPTIONS.map((iconName) => {
                      const Icon = getCategoryIcon(iconName);
                      return (
                        <button
                          key={iconName}
                          type="button"
                          aria-label={iconName}
                          title={iconName}
                          onClick={() => setNewCatIcon(iconName)}
                          className={`h-8 w-8 rounded-[var(--radius-control)] inline-flex items-center justify-center cursor-pointer transition-colors ${
                            newCatIcon === iconName
                              ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                              : 'bg-[var(--surface)] text-[var(--ink-secondary)] atlas-interactive'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CATEGORY_COLOR_PRESETS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={hex}
                          onClick={() => setNewCatColor(hex)}
                          className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform ${
                            newCatColor === hex
                              ? 'border-[var(--ink-primary)] scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={creatingCategory}
                      disabled={!newCatName.trim()}
                      onClick={handleCreateCategory}
                    >
                      {t('app.create')}
                    </Button>
                  </div>
                </InsetPanel>
              )}
            </div>
          )}

          {readOnly ? (
            (startTime || endTime || baseOpeningHours.length > 0) && (
              <div className="space-y-1.5">
                {(startTime || endTime) && (
                  <div className="flex items-center gap-2 text-sm text-[var(--ink-secondary)] font-numeric">
                    <Clock className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
                    <span className="inline-flex items-baseline">
                      <span>
                        {startTime || '-'}
                        {endTime ? ` – ${endTime}` : ''}
                      </span>
                      {isOvernightRange(startTime, endTime) && (
                        <sup
                          aria-label={t('timeline.nextDayAria')}
                          className="ms-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                        >
                          +1
                        </sup>
                      )}
                    </span>
                    {stop.isTimeFixed && startTime && (
                      <span className="px-1.5 py-0.5 rounded-[var(--radius-inner)] bg-[var(--surface-inset)] border border-[var(--border-strong)] text-[11px] font-sans font-medium text-[var(--ink-secondary)]">
                        {t('timeline.fixedTimeBadge')}
                      </span>
                    )}
                  </div>
                )}
                {baseOpeningHours.length > 0 && (
                  <div className="flex items-baseline gap-2 text-xs text-[var(--ink-secondary)]">
                    <span className="font-medium text-[var(--ink-muted)] shrink-0">
                      {t('stopDetail.openingHours')}:
                    </span>
                    <span className="font-numeric inline-flex flex-wrap items-baseline">
                      {baseOpeningHours.map((w, idx) => (
                        <span
                          key={`${w.from}-${w.to}-${idx}`}
                          className="inline-flex items-baseline"
                        >
                          {idx > 0 && (
                            <span className="me-1.5 text-[var(--ink-muted)]">,</span>
                          )}
                          <span>{`${w.from}–${w.to}`}</span>
                          {isOvernightRange(w.from, w.to) && (
                            <sup
                              aria-label={t('timeline.nextDayAria')}
                              className="ms-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                            >
                              +1
                            </sup>
                          )}
                        </span>
                      ))}
                    </span>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="stop-start">{t('timeline.startTime')}</FieldLabel>
                    <Input
                      id="stop-start"
                      type="time"
                      className="font-numeric"
                      value={startTime}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStartTime(val);
                        if (!val) setIsTimeFixed(false);
                      }}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="stop-end">{t('timeline.endTime')}</FieldLabel>
                    <Input
                      id="stop-end"
                      type="time"
                      className="font-numeric"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                    />
                  </div>
                </div>
                <Switch
                  id="stop-time-fixed"
                  checked={Boolean(startTime) && isTimeFixed}
                  disabled={!startTime}
                  onCheckedChange={setIsTimeFixed}
                  label={t('timeline.fixedTime')}
                  hint={
                    !startTime
                      ? t('timeline.fixedTimeNeedsStart')
                      : t('timeline.fixedTimeHint')
                  }
                />
              </div>

              <div className="rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  aria-expanded={openingHoursOpen}
                  onClick={() => {
                    if (!openingHoursOpen && openingHours.length === 0) {
                      setOpeningHours([{ from: '', to: '' }]);
                    }
                    setOpeningHoursOpen(!openingHoursOpen);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] cursor-pointer select-none text-start"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight
                      className={`h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform ${
                        openingHoursOpen ? 'rotate-90' : ''
                      }`}
                    />
                    <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    <span>{t('stopDetail.openingHours')}</span>
                  </span>
                  {normalizedOpeningHours.length > 0 && !openingHoursOpen && (
                    <span className="font-numeric text-[11px] font-normal text-[var(--ink-muted)] truncate">
                      {normalizedOpeningHours.map((w) => `${w.from}–${w.to}`).join(', ')}
                    </span>
                  )}
                </button>
                {openingHoursOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-[var(--border-subtle)] space-y-2">
                    {openingHours.map((row, idx) => {
                      const overnight = Boolean(
                        row.from && row.to && isOvernightRange(row.from, row.to)
                      );
                      return (
                        <div key={idx} className="flex items-end gap-1.5">
                          <div className="grid grid-cols-2 gap-2 flex-1 min-w-0">
                            <div>
                              {idx === 0 ? (
                                <FieldLabel htmlFor={`stop-open-from-${idx}`}>
                                  {t('stopDetail.openingHoursFrom')}
                                </FieldLabel>
                              ) : (
                                <label
                                  htmlFor={`stop-open-from-${idx}`}
                                  className="sr-only"
                                >
                                  {t('stopDetail.openingHoursFrom')}
                                </label>
                              )}
                              <Input
                                id={`stop-open-from-${idx}`}
                                type="time"
                                inputSize="sm"
                                className="font-numeric bg-[var(--surface)]"
                                value={row.from}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setOpeningHours((prev) =>
                                    prev.map((w, i) =>
                                      i === idx ? { ...w, from: val } : w
                                    )
                                  );
                                }}
                              />
                            </div>
                            <div>
                              {idx === 0 ? (
                                <FieldLabel htmlFor={`stop-open-to-${idx}`}>
                                  {t('stopDetail.openingHoursUntil')}
                                </FieldLabel>
                              ) : (
                                <label
                                  htmlFor={`stop-open-to-${idx}`}
                                  className="sr-only"
                                >
                                  {t('stopDetail.openingHoursUntil')}
                                </label>
                              )}
                              <div className="flex items-center gap-1">
                                <Input
                                  id={`stop-open-to-${idx}`}
                                  type="time"
                                  inputSize="sm"
                                  className="font-numeric bg-[var(--surface)] flex-1 min-w-0"
                                  value={row.to}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setOpeningHours((prev) =>
                                      prev.map((w, i) =>
                                        i === idx ? { ...w, to: val } : w
                                      )
                                    );
                                  }}
                                />
                                {overnight && (
                                  <span
                                    aria-label={t('timeline.nextDayAria')}
                                    className="text-[11px] font-semibold font-numeric text-[var(--ink-muted)] shrink-0"
                                  >
                                    +1
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <IconButton
                            type="button"
                            variant="ghost"
                            aria-label={t('stopDetail.removeOpeningHours')}
                            title={t('stopDetail.removeOpeningHours')}
                            className="text-[var(--ink-muted)] hover:text-[var(--danger-ink)] shrink-0"
                            onClick={() => {
                              const next = openingHours.filter((_, i) => i !== idx);
                              setOpeningHours(next);
                              if (next.length === 0) {
                                setOpeningHoursOpen(false);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                      );
                    })}
                    {openingHours.length < MAX_OPENING_HOURS_WINDOWS && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 -ms-2 text-xs text-[var(--ink-secondary)]"
                        onClick={() =>
                          setOpeningHours((prev) =>
                            prev.length < MAX_OPENING_HOURS_WINDOWS
                              ? [...prev, { from: '', to: '' }]
                              : prev
                          )
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t('stopDetail.addOpeningHours')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {weather && (
            <StopWeatherDetail
              weather={weather}
              tempUnit={tempUnit}
              distanceUnit={distanceUnit}
              fetchedAt={weatherFetchedAt}
            />
          )}

          <div className="space-y-2.5">
            {readOnly ? (
              address && (
                <div className="flex items-start gap-2 text-sm text-[var(--ink-secondary)]">
                  <MapPin className="h-4 w-4 text-[var(--ink-muted)] shrink-0 mt-0.5" />
                  <span>{address}</span>
                </div>
              )
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="stop-address"
                    className="text-xs font-semibold text-[var(--ink-secondary)] leading-snug"
                  >
                    {t('stopDetail.address')}
                  </label>
                  {onPickLocation && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 -me-2 text-xs text-[var(--route-ink)]"
                      onClick={() => onPickLocation(stop)}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {t('stopDetail.pickOnMap')}
                    </Button>
                  )}
                </div>
                <Input
                  id="stop-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
            )}

            {(!readOnly || latitude || longitude) && (
              <details
                open={coordsOpen}
                onToggle={(e) => {
                  const next = e.currentTarget.open;
                  setCoordsOpen((prev) => (prev === next ? prev : next));
                }}
                className="group rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]"
              >
                <summary className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform group-open:rotate-90" />
                    {t('stopDetail.coordinates')}
                  </span>
                  {latitude && longitude && (
                    <span className="font-numeric text-[11px] font-normal text-[var(--ink-muted)] truncate">
                      {Number(latitude).toFixed(4)}, {Number(longitude).toFixed(4)}
                    </span>
                  )}
                </summary>
                <div className="px-3 pb-3 pt-2 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="stop-lat">{t('stopDetail.latitude')}</FieldLabel>
                    <Input
                      id="stop-lat"
                      type="number"
                      step="any"
                      inputSize="sm"
                      disabled={readOnly}
                      className="font-numeric bg-[var(--surface)]"
                      value={latitude}
                      onChange={(e) => setLatitude(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="stop-lng">{t('stopDetail.longitude')}</FieldLabel>
                    <Input
                      id="stop-lng"
                      type="number"
                      step="any"
                      inputSize="sm"
                      disabled={readOnly}
                      className="font-numeric bg-[var(--surface)]"
                      value={longitude}
                      onChange={(e) => setLongitude(e.target.value)}
                    />
                  </div>
                </div>
              </details>
            )}
          </div>

          {(!readOnly ||
            websiteUrl ||
            bookingRef ||
            checkIn ||
            checkOut ||
            venueOrSeat) && (
            <details
              open={bookingOpen}
              onToggle={(e) => {
                const next = e.currentTarget.open;
                setBookingOpen((prev) => (prev === next ? prev : next));
              }}
              className="group rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]"
            >
              <summary className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-1.5">
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform group-open:rotate-90" />
                  {t('stopDetail.bookingDetails')}
                </span>
                {bookingRef && (
                  <code className="font-numeric text-[11px] font-semibold text-[var(--route-ink)] truncate">
                    {bookingRef}
                  </code>
                )}
              </summary>
              <div className="px-3 pb-3.5 pt-2.5 border-t border-[var(--border-subtle)] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="stop-website">{t('stopDetail.website')}</FieldLabel>
                    {readOnly ? (
                      safeWebsiteHref ? (
                        <a
                          href={safeWebsiteHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-medium text-[var(--route-ink)] hover:underline break-all"
                        >
                          {websiteUrl}
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                      ) : (
                        <p className="text-sm text-[var(--ink-muted)]">-</p>
                      )
                    ) : (
                      <Input
                        id="stop-website"
                        type="url"
                        className="bg-[var(--surface)]"
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://..."
                      />
                    )}
                  </div>
                  <div>
                    <FieldLabel htmlFor="stop-booking">
                      {t('stopDetail.bookingRef')}
                    </FieldLabel>
                    {readOnly ? (
                      <p className="text-sm font-semibold font-numeric text-[var(--ink-primary)]">
                        {bookingRef || '-'}
                      </p>
                    ) : (
                      <Input
                        id="stop-booking"
                        className="font-numeric bg-[var(--surface)]"
                        value={bookingRef}
                        onChange={(e) => setBookingRef(e.target.value)}
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="stop-checkin">{t('stopDetail.checkIn')}</FieldLabel>
                    {readOnly ? (
                      <p className="text-sm font-numeric text-[var(--ink-primary)]">
                        {checkIn || '-'}
                      </p>
                    ) : (
                      <Input
                        id="stop-checkin"
                        type="time"
                        className="font-numeric bg-[var(--surface)]"
                        value={checkIn}
                        onChange={(e) => setCheckIn(e.target.value)}
                      />
                    )}
                  </div>
                  <div>
                    <FieldLabel htmlFor="stop-checkout">
                      {t('stopDetail.checkOut')}
                    </FieldLabel>
                    {readOnly ? (
                      <p className="text-sm font-numeric text-[var(--ink-primary)]">
                        {checkOut || '-'}
                      </p>
                    ) : (
                      <Input
                        id="stop-checkout"
                        type="time"
                        className="font-numeric bg-[var(--surface)]"
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                      />
                    )}
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="stop-venue">
                    {t('stopDetail.venueOrSeat')}
                  </FieldLabel>
                  {readOnly ? (
                    <p className="text-sm text-[var(--ink-primary)]">
                      {venueOrSeat || '-'}
                    </p>
                  ) : (
                    <Input
                      id="stop-venue"
                      className="bg-[var(--surface)]"
                      value={venueOrSeat}
                      onChange={(e) => setVenueOrSeat(e.target.value)}
                    />
                  )}
                </div>
              </div>
            </details>
          )}

          <div>
            {readOnly ? (
              stop.notes?.trim() ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <SectionLabel>{t('stopDetail.notes')}</SectionLabel>
                    {stop.isPrivateNotes && (
                      <Badge tone="neutral">
                        <Lock className="h-3 w-3" />
                        {t('timeline.privateNote')}
                      </Badge>
                    )}
                  </div>
                  <InsetPanel>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                      {stop.notes}
                    </p>
                  </InsetPanel>
                </div>
              ) : null
            ) : (
              <>
                <FieldLabel htmlFor="stop-notes">{t('stopDetail.notes')}</FieldLabel>
                <Textarea
                  id="stop-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('stopDetail.notesPlaceholder')}
                />
                <Checkbox
                  checked={isPrivateNotes}
                  onChange={setIsPrivateNotes}
                  className="mt-1"
                  label={
                    <>
                      <Lock className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                      <span>{t('stopDetail.isPrivateNotes')}</span>
                    </>
                  }
                />
              </>
            )}
          </div>

          {(photos.length > 0 || (!readOnly && onUploadAttachment)) && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <SectionLabel>
                {t('stopDetail.photos')} ({photos.length})
              </SectionLabel>

              {!readOnly && onUploadAttachment && (
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setEditorFile(f);
                    e.target.value = '';
                  }}
                />
              )}

              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative group atlas-image-frame aspect-square bg-[var(--surface-inset)]"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto({ id: photo.id, label: photo.label })}
                      className="w-full h-full block cursor-pointer"
                      aria-label={photo.label}
                    >
                      <AttachmentPhoto
                        attachmentId={photo.id}
                        shareToken={shareToken}
                        alt={photo.label}
                        sizes="150px"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    {!readOnly && onDeleteAttachment && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteAtt(photo)}
                        aria-label={t('app.delete')}
                        className="absolute top-1.5 right-1.5 h-8 w-8 rounded-full bg-black/65 text-white inline-flex items-center justify-center opacity-100 fine:sm:opacity-0 fine:sm:group-hover:opacity-100 coarse:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-1.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                {!readOnly && onUploadAttachment && (
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="aspect-square rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-inset)] hover:border-[var(--route-primary)] hover:text-[var(--route-ink)] text-[var(--ink-muted)] flex flex-col items-center justify-center gap-1.5 p-2 text-center transition-colors cursor-pointer"
                  >
                    <Camera className="h-5 w-5" />
                    <span className="text-[11px] font-semibold leading-tight">
                      {t('stopDetail.uploadPhoto')}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {(tickets.length > 0 || (!readOnly && onUploadAttachment)) && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionLabel>
                  {t('stopDetail.attachments')} ({tickets.length})
                </SectionLabel>
                {!readOnly && onUploadAttachment && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={ticketInputRef}
                      type="file"
                      accept="application/pdf,image/*"
                      className="hidden"
                      onChange={handleTicketUpload}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={uploadingTicket}
                      onClick={() => ticketInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {t('stopDetail.uploadTicket')}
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
                )}
              </div>

              {linkOpen && !readOnly && (
                <InsetPanel className="space-y-2">
                  <Input
                    inputSize="sm"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder={t('stopDetail.linkLabel')}
                  />
                  <Input
                    inputSize="sm"
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://..."
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={addingLink}
                      onClick={() => setLinkOpen(false)}
                    >
                      {t('app.cancel')}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={addingLink}
                      disabled={!linkUrl.trim()}
                      onClick={handleAddLink}
                    >
                      {t('app.add')}
                    </Button>
                  </div>
                </InsetPanel>
              )}

              {tickets.length > 0 && (
                <div className="space-y-2">
                  {tickets.map((att) => (
                    <AttachmentRow
                      key={att.id}
                      attachment={att}
                      shareToken={shareToken}
                      readOnly={readOnly}
                      compact
                      onPreview={setPreviewTicket}
                      onDelete={onDeleteAttachment ? setPendingDeleteAtt : undefined}
                      deleting={deletingAttachment && pendingDeleteAtt?.id === att.id}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </form>
      </Drawer>

      <Dialog
        open={Boolean(previewPhoto)}
        onOpenChange={(v) => {
          if (!v) setPreviewPhoto(null);
        }}
        title={previewPhoto?.label ?? ''}
        maxWidthClass="sm:max-w-3xl"
      >
        {previewPhoto && (
          <img
            src={previewPhotoUrl ?? api.attachments.url(previewPhoto.id, shareToken)}
            alt={previewPhoto.label}
            className="w-full max-h-[75dvh] object-contain rounded-[var(--radius-control)]"
          />
        )}
      </Dialog>

      <TicketPreviewDialog
        attachment={previewTicket}
        shareToken={shareToken}
        onClose={() => setPreviewTicket(null)}
      />

      <ImageEditorModal
        open={Boolean(editorFile)}
        file={editorFile}
        onClose={() => setEditorFile(null)}
        onSave={async (blob, fileName) => {
          setEditorFile(null);
          if (!onUploadAttachment) return;
          try {
            await onUploadAttachment({
              stopId: stop.id,
              kind: 'Image',
              label: fileName,
              file: blob,
              fileName,
            });
          } catch (err) {
            toastError(err);
          }
        }}
      />

      <ConfirmDialog
        open={discardConfirmOpen}
        onOpenChange={setDiscardConfirmOpen}
        title={t('app.unsavedTitle')}
        confirmLabel={t('app.discard')}
        cancelLabel={t('app.keepEditing')}
        tone="danger"
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          onOpenChange(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteAtt)}
        onOpenChange={(v) => {
          if (!v && !deletingAttachment) setPendingDeleteAtt(null);
        }}
        title={t('app.delete')}
        description={pendingDeleteAtt?.label}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={deletingAttachment}
        onConfirm={handleConfirmDeleteAttachment}
      />

      <ConfirmDialog
        open={deleteStopConfirmOpen}
        onOpenChange={(v) => {
          if (!v && !deletingStop) setDeleteStopConfirmOpen(false);
        }}
        title={t('stopDetail.deleteStop')}
        description={stop.title}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={deletingStop}
        onConfirm={handleConfirmFallbackDeleteStop}
      />
    </>
  );
}
