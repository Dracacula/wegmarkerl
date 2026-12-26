import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  ChevronRight,
  CloudOff,
  Compass,
  Download,
  ImagePlus,
  Map,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import { useOptionalAuth } from '@/app/AuthContext';
import type { TripSummaryDto } from '@/lib/types';
import { errorMessage, makeToastError } from '@/lib/formatters';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FieldLabel,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuLink,
  MenuSeparator,
  Skeleton,
  Switch,
  Textarea,
  useToast,
} from '@/components/ui';
import { formatDateRange, getAppLocale } from '@/i18n';
import { keepsTripsOnPhone } from '@/lib/androidApp';
import { useCanReachTrips } from '@/lib/connection';
import { cacheTripForOffline } from '@/lib/offline';
import { AttachmentPhoto } from '@/components/media/AttachmentPhoto';
import { ImageEditorModal } from '@/components/media/ImageEditorModal';
import { EditTripDialog } from '@/components/trips/EditTripDialog';
import { PendingInvitations } from '@/components/trips/PendingInvitations';
import { SettingsMenu } from '@/components/layout/SettingsMenu';

const TRIP_ACCENTS = [
  { hue: 162, glyph: 'compass' },
  { hue: 205, glyph: 'map' },
  { hue: 34, glyph: 'compass' },
  { hue: 14, glyph: 'map' },
  { hue: 252, glyph: 'compass' },
  { hue: 138, glyph: 'map' },
] as const;

function getTripAccent(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return TRIP_ACCENTS[Math.abs(hash) % TRIP_ACCENTS.length];
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalIsoDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function daysBetween(fromIso: string, toIso: string): number {
  const msPerDay = 86_400_000;
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  return Math.round((to.getTime() - from.getTime()) / msPerDay);
}

/** Widths of the covers in the 1120px wide page with one, two or three cards in a row. */
const CARD_COVER_SIZES = '(min-width: 1120px) 340px, (min-width: 1024px) 32vw, (min-width: 640px) 46vw, 92vw';
const HERO_COVER_SIZES = '(min-width: 1120px) 1056px, 94vw';

function TripCoverSurface({
  trip,
  aspectClass,
  sizes,
  offerOriginal,
}: {
  trip: TripSummaryDto;
  aspectClass: string;
  sizes: string;
  offerOriginal?: boolean;
}) {
  const accent = getTripAccent(trip.id);
  const Glyph = accent.glyph === 'map' ? Map : Compass;

  return (
    <div className={`${aspectClass} w-full bg-[var(--surface-inset)] relative overflow-hidden shrink-0`}>
      {trip.coverAttachmentId ? (
        <div className="atlas-image-frame w-full h-full rounded-none">
          <AttachmentPhoto
            attachmentId={trip.coverAttachmentId}
            alt={trip.title}
            sizes={sizes}
            offerOriginal={offerOriginal}
            className="w-full h-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.02]"
          />
        </div>
      ) : (
        <div
          className="w-full h-full atlas-contour flex items-center justify-center"
          style={{
            backgroundColor: `hsl(${accent.hue} 34% 48% / 0.11)`,
          }}
        >
          <Glyph
            className="h-9 w-9"
            style={{ color: `hsl(${accent.hue} 44% 44% / 0.6)` }}
            strokeWidth={1.6}
          />
        </div>
      )}
    </div>
  );
}

function TripOverflowMenu({
  trip,
  online,
  onEdit,
  onChangeCover,
  onDelete,
}: {
  trip: TripSummaryDto;
  online: boolean;
  onEdit: (trip: TripSummaryDto) => void;
  onChangeCover: (trip: TripSummaryDto) => void;
  onDelete: (trip: TripSummaryDto) => void;
}) {
  const { t } = useTranslation();
  const canEdit = trip.role === 'Owner' || trip.role === 'Editor';

  return (
    <div className="absolute top-2.5 end-2.5 z-10">
      <Menu
        align="end"
        trigger={
          <IconButton
            variant="secondary"
            aria-label={t('timeline.moreActions')}
            title={t('timeline.moreActions')}
            className="bg-[var(--surface)]/92 backdrop-blur-[2px] shadow-xs"
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        }
      >
        {canEdit && (
          <>
            <MenuItem disabled={!online} onSelect={() => onEdit(trip)}>
              <Pencil className="h-4 w-4 text-[var(--ink-secondary)]" />
              {t('trips.editTrip')}
            </MenuItem>
            <MenuItem disabled={!online} onSelect={() => onChangeCover(trip)}>
              <Camera className="h-4 w-4 text-[var(--ink-secondary)]" />
              {t('trips.changeCover')}
            </MenuItem>
          </>
        )}
        <MenuLink href={api.trips.exportUrl(trip.id)} download>
          <Download className="h-4 w-4 text-[var(--ink-secondary)]" />
          {t('trips.exportZip')}
        </MenuLink>
        {trip.role === 'Owner' && (
          <>
            <MenuSeparator />
            <MenuItem tone="danger" disabled={!online} onSelect={() => onDelete(trip)}>
              <Trash2 className="h-4 w-4" />
              {t('trips.deleteTrip')}
            </MenuItem>
          </>
        )}
      </Menu>
    </div>
  );
}

function TripCard({
  trip,
  online,
  roleLabel,
  onEdit,
  onChangeCover,
  onDelete,
}: {
  trip: TripSummaryDto;
  online: boolean;
  roleLabel: (role: TripSummaryDto['role']) => string;
  onEdit: (trip: TripSummaryDto) => void;
  onChangeCover: (trip: TripSummaryDto) => void;
  onDelete: (trip: TripSummaryDto) => void;
}) {
  const { t } = useTranslation();
  const locale = getAppLocale();
  const dateRange = formatDateRange(trip.startDate, trip.endDate, locale);

  return (
    <div className="relative atlas-card atlas-card-hover overflow-hidden flex flex-col transition-shadow group">
      <Link
        to={`/trips/${trip.id}`}
        className="flex-1 flex flex-col min-w-0 text-inherit no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-primary)] focus-visible:ring-inset rounded-[var(--radius-card)]"
      >
        <TripCoverSurface trip={trip} aspectClass="aspect-[3/2]" sizes={CARD_COVER_SIZES} />

        <div className="p-4 flex-1 flex flex-col min-w-0">
          <h3 className="text-base font-semibold leading-snug text-[var(--ink-primary)] line-clamp-2">
            {trip.title}
          </h3>

          <p className="mt-1.5 text-[13px] font-medium font-numeric tracking-wide text-[var(--ink-secondary)] truncate">
            {dateRange || t('trips.undated')}
          </p>

          <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-numeric text-[var(--ink-muted)] truncate">
              {t('trips.daysCount', { count: trip.dayCount })}
              {' · '}
              {t('trips.stopsCount', { count: trip.stopCount })}
            </span>
            {!keepsTripsOnPhone() && (
              <Badge tone={trip.role === 'Owner' ? 'primary' : 'neutral'}>{roleLabel(trip.role)}</Badge>
            )}
          </div>
        </div>
      </Link>

      <TripOverflowMenu
        trip={trip}
        online={online}
        onEdit={onEdit}
        onChangeCover={onChangeCover}
        onDelete={onDelete}
      />
    </div>
  );
}

function NextDepartureHero({
  trip,
  todayIso,
  online,
  roleLabel,
  onEdit,
  onChangeCover,
  onDelete,
}: {
  trip: TripSummaryDto;
  todayIso: string;
  online: boolean;
  roleLabel: (role: TripSummaryDto['role']) => string;
  onEdit: (trip: TripSummaryDto) => void;
  onChangeCover: (trip: TripSummaryDto) => void;
  onDelete: (trip: TripSummaryDto) => void;
}) {
  const { t } = useTranslation();
  const locale = getAppLocale();
  const dateRange = formatDateRange(trip.startDate, trip.endDate, locale);

  const countdownLabel = useMemo(() => {
    const start = trip.startDate;
    const end = trip.endDate;
    if (start) {
      const diff = daysBetween(todayIso, start);
      if (diff > 0) return t('trips.inDays', { count: diff });
      if (diff === 0) return t('trips.inDaysToday');
      if (!end || end >= todayIso) return t('trips.inProgress');
    } else if (end) {
      const diff = daysBetween(todayIso, end);
      if (diff > 0) return t('trips.inDays', { count: diff });
      if (diff === 0) return t('trips.inDaysToday');
    }
    return null;
  }, [todayIso, trip.endDate, trip.startDate, t]);

  return (
    <section aria-label={t('trips.nextDeparture')}>
      <div className="relative atlas-card atlas-card-hover overflow-hidden transition-shadow group">
        <Link
          to={`/trips/${trip.id}`}
          className="block text-inherit no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-primary)] focus-visible:ring-inset rounded-[var(--radius-card)]"
        >
          <div className="relative">
            <TripCoverSurface trip={trip} aspectClass="aspect-[16/9] md:aspect-[21/9]" sizes={HERO_COVER_SIZES} offerOriginal />
            <div className="absolute top-3 start-3 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--surface)]/92 backdrop-blur-[2px] text-[11px] font-semibold uppercase tracking-wider text-[var(--route-ink)] shadow-xs">
                {t('trips.nextDeparture')}
              </span>
              {countdownLabel && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--route-primary)] text-[var(--ink-inverse)] text-xs font-semibold font-numeric shadow-xs">
                  {countdownLabel}
                </span>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl sm:text-2xl font-semibold leading-snug text-[var(--ink-primary)] line-clamp-2">
                {trip.title}
              </h2>
              {trip.description && (
                <p className="mt-1 text-sm text-[var(--ink-muted)] line-clamp-1">
                  {trip.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 shrink-0 sm:justify-end">
              {dateRange && (
                <span className="text-sm font-semibold font-numeric tracking-wide text-[var(--ink-primary)]">
                  {dateRange}
                </span>
              )}
              <span className="text-xs font-numeric text-[var(--ink-muted)]">
                {t('trips.daysCount', { count: trip.dayCount })}
                {' · '}
                {t('trips.stopsCount', { count: trip.stopCount })}
              </span>
              {!keepsTripsOnPhone() && (
                <Badge tone={trip.role === 'Owner' ? 'primary' : 'neutral'}>{roleLabel(trip.role)}</Badge>
              )}
            </div>
          </div>
        </Link>

        <TripOverflowMenu
          trip={trip}
          online={online}
          onEdit={onEdit}
          onChangeCover={onChangeCover}
          onDelete={onDelete}
        />
      </div>
    </section>
  );
}

export function TripsDashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const { pushToast } = useToast();
  const online = useCanReachTrips();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [createDefaultJourneys, setCreateDefaultJourneys] = useState(false);
  const [newCoverFile, setNewCoverFile] = useState<File | null>(null);
  const [editingCoverTripId, setEditingCoverTripId] = useState<string | null>(null);
  const [editingCoverFile, setEditingCoverFile] = useState<File | null>(null);
  const [editingTrip, setEditingTrip] = useState<TripSummaryDto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TripSummaryDto | null>(null);

  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);
  const todayIso = useMemo(() => getLocalTodayIso(), []);

  const tripsQuery = useQuery({
    queryKey: ['trips'],
    queryFn: () => api.trips.list(),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const created = await api.trips.create({
        title: title.trim(),
        description: description.trim() || undefined,
        startDate: startDate || null,
        endDate: endDate || null,
        createDefaultJourneys,
      });
      if (newCoverFile) {
        const uploaded = await api.attachments.upload(created.id, {
          ownerType: 'Trip',
          ownerId: created.id,
          kind: 'Image',
          label: newCoverFile.name,
          file: newCoverFile,
          fileName: newCoverFile.name,
        });
        await api.trips.update(created.id, { coverAttachmentId: uploaded.id });
      }
      return created;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setStartDate('');
      setEndDate('');
      setCreateDefaultJourneys(false);
      setNewCoverFile(null);
      pushToast({ title: t('trips.createdSuccess') });
      navigate(`/trips/${created.id}`);
    },
    onError: toastError,
  });

  const coverUpdateMutation = useMutation({
    mutationFn: async ({
      tripId,
      blob,
      fileName,
    }: {
      tripId: string;
      blob: Blob;
      fileName: string;
    }) => {
      const uploaded = await api.attachments.upload(tripId, {
        ownerType: 'Trip',
        ownerId: tripId,
        kind: 'Image',
        label: fileName,
        file: blob,
        fileName,
      });
      await api.trips.update(tripId, { coverAttachmentId: uploaded.id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('trips.coverUpdated') });
    },
    onError: toastError,
    onSettled: () => {
      setEditingCoverFile(null);
      setEditingCoverTripId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (tripId: string) => api.trips.delete(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      setConfirmDelete(null);
    },
    onError: toastError,
  });

  const importMutation = useMutation({
    mutationFn: (file: File) => api.trips.importZip(file),
    onSuccess: (imported) => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('trips.importSuccess') });
      navigate(`/trips/${imported.id}`);
    },
    onError: toastError,
  });

  const handleCardCoverFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && editingCoverTripId) {
      setEditingCoverFile(file);
    }
    e.target.value = '';
  };

  const handleSaveEditedCover = async (blob: Blob, fileName: string) => {
    if (!editingCoverTripId) return;
    await coverUpdateMutation.mutateAsync({
      tripId: editingCoverTripId,
      blob,
      fileName,
    });
  };

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      importMutation.mutate(file);
    }
    e.target.value = '';
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    createMutation.mutate();
  };

  const handleStartCoverChange = (trip: TripSummaryDto) => {
    setEditingCoverTripId(trip.id);
    coverInputRef.current?.click();
  };

  const roleLabel = (role: TripSummaryDto['role']) => {
    if (role === 'Owner') return t('trips.roleOwner');
    if (role === 'Editor') return t('trips.roleEditor');
    return t('trips.roleViewer');
  };

  const trips = tripsQuery.data ?? [];
  const hasTrips = trips.length > 0;

  const { nextDeparture, moreUpcoming, undated, past } = useMemo(() => {
    const upcomingList: TripSummaryDto[] = [];
    const undatedList: TripSummaryDto[] = [];
    const pastList: TripSummaryDto[] = [];

    for (const trip of trips) {
      const effectiveEnd = trip.endDate || trip.startDate;
      if (!effectiveEnd) {
        undatedList.push(trip);
      } else if (effectiveEnd >= todayIso) {
        upcomingList.push(trip);
      } else {
        pastList.push(trip);
      }
    }

    upcomingList.sort((a, b) =>
      (a.startDate || a.endDate || '').localeCompare(b.startDate || b.endDate || '')
    );
    undatedList.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    pastList.sort((a, b) =>
      (b.endDate || b.startDate || '').localeCompare(a.endDate || a.startDate || '')
    );

    const [first, ...rest] = upcomingList;
    return {
      nextDeparture: first ?? null,
      moreUpcoming: rest,
      undated: undatedList,
      past: pastList,
    };
  }, [trips, todayIso]);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--canvas)]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={handleImportChange}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCardCoverFileChange}
      />

      <AppHeader
        sticky
        leading={
          <div className="flex items-center gap-2 min-w-0">
            <BrandMark />
            {!online && (
              <Badge tone="walk" className="shrink-0">
                <CloudOff className="h-3 w-3" />
                <span className="hidden sm:inline">{t('app.offline')}</span>
              </Badge>
            )}
          </div>
        }
        trailing={<SettingsMenu showLogout />}
      />

      <main className="w-full max-w-[1120px] mx-auto px-4 sm:px-8 py-6 sm:py-8 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[var(--ink-primary)] font-numeric">
            {t('trips.title')}
          </h1>

          {hasTrips && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="md"
                className="hidden sm:inline-flex"
                loading={importMutation.isPending}
                disabled={!online}
                onClick={() => fileInputRef.current?.click()}
                title={!online ? t('app.offlineReadOnly') : t('trips.importZip')}
              >
                <Upload className="h-4 w-4" />
                {t('trips.importZip')}
              </Button>

              <div className="sm:hidden">
                <Menu
                  align="end"
                  trigger={
                    <IconButton
                      variant="secondary"
                      aria-label={t('timeline.moreActions')}
                      title={t('timeline.moreActions')}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </IconButton>
                  }
                >
                  <MenuItem
                    disabled={!online || importMutation.isPending}
                    onSelect={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4 text-[var(--ink-secondary)]" />
                    {t('trips.importZip')}
                  </MenuItem>
                </Menu>
              </div>

              <Button
                variant="primary"
                size="md"
                onClick={() => setCreateOpen(true)}
                disabled={!online}
                title={!online ? t('app.offlineReadOnly') : undefined}
              >
                <Plus className="h-4 w-4" />
                {t('trips.newTrip')}
              </Button>
            </div>
          )}
        </div>

        {!keepsTripsOnPhone() && <PendingInvitations enabled={online} />}

        {tripsQuery.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="atlas-card overflow-hidden flex flex-col">
                <Skeleton className="aspect-[3/2] w-full rounded-none" />
                <div className="p-4 space-y-2.5">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3.5 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : tripsQuery.isError ? (
          <Alert
            tone="danger"
            title={t('app.loadFailed')}
            description={errorMessage(tripsQuery.error)}
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => tripsQuery.refetch()}
              >
                {t('app.retry')}
              </Button>
            }
          />
        ) : !hasTrips ? (
          <div className="atlas-card max-w-lg mx-auto mt-6">
            <EmptyState
              icon={<Compass className="h-6 w-6" />}
              title={t('trips.emptyTitle')}
              description={t('trips.emptySubtitle')}
              action={
                <Button
                  variant="primary"
                  onClick={() => setCreateOpen(true)}
                  disabled={!online}
                  title={!online ? t('app.offlineReadOnly') : undefined}
                >
                  <Plus className="h-4 w-4" />
                  {t('trips.newTrip')}
                </Button>
              }
              secondaryAction={
                <Button
                  variant="secondary"
                  loading={importMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!online}
                  title={!online ? t('app.offlineReadOnly') : undefined}
                >
                  <Upload className="h-4 w-4" />
                  {t('trips.importZip')}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="space-y-8">
            {nextDeparture && (
              <NextDepartureHero
                trip={nextDeparture}
                todayIso={todayIso}
                online={online}
                roleLabel={roleLabel}
                onEdit={setEditingTrip}
                onChangeCover={handleStartCoverChange}
                onDelete={setConfirmDelete}
              />
            )}

            {moreUpcoming.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">
                    {t('trips.upcoming')}
                  </h2>
                  <Badge tone="neutral" className="font-numeric">
                    {moreUpcoming.length}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {moreUpcoming.map((trip) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      online={online}
                      roleLabel={roleLabel}
                      onEdit={setEditingTrip}
                      onChangeCover={handleStartCoverChange}
                      onDelete={setConfirmDelete}
                    />
                  ))}
                </div>
              </section>
            )}

            {undated.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">
                    {t('trips.undated')}
                  </h2>
                  <Badge tone="neutral" className="font-numeric">
                    {undated.length}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {undated.map((trip) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      online={online}
                      roleLabel={roleLabel}
                      onEdit={setEditingTrip}
                      onChangeCover={handleStartCoverChange}
                      onDelete={setConfirmDelete}
                    />
                  ))}
                </div>
              </section>
            )}

            {past.length > 0 && (
              <details className="group border-t border-[var(--border-subtle)] pt-4">
                <summary className="list-none cursor-pointer inline-flex items-center gap-2 py-1.5 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] select-none [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="h-4 w-4 transition-transform duration-150 group-open:rotate-90" />
                  <span>{t('trips.past')}</span>
                  <Badge tone="neutral" className="font-numeric">
                    {past.length}
                  </Badge>
                </summary>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {past.map((trip) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      online={online}
                      roleLabel={roleLabel}
                      onEdit={setEditingTrip}
                      onChangeCover={handleStartCoverChange}
                      onDelete={setConfirmDelete}
                    />
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </main>

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t('trips.newTrip')}
        sheetOnMobile
        footer={
          <>
            <Button
              variant="ghost"
              disabled={createMutation.isPending}
              onClick={() => setCreateOpen(false)}
            >
              {t('app.cancel')}
            </Button>
            <Button
              type="submit"
              form="create-trip-form"
              variant="primary"
              loading={createMutation.isPending}
              disabled={!title.trim()}
            >
              {t('trips.createTrip')}
            </Button>
          </>
        }
      >
        <form id="create-trip-form" onSubmit={handleCreateSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="trip-title">{t('trips.tripTitle')}</FieldLabel>
            <Input
              id="trip-title"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('trips.tripTitlePlaceholder')}
            />
          </div>

          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="trip-start" hint={t('app.optional')}>
                {t('trips.startDate')}
              </FieldLabel>
              <Input
                id="trip-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="trip-end" hint={t('app.optional')}>
                {t('trips.endDate')}
              </FieldLabel>
              <Input
                id="trip-end"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <Switch
            id="trip-travel-days"
            checked={createDefaultJourneys}
            onCheckedChange={setCreateDefaultJourneys}
            label={t('trips.travelDaysSwitch')}
          />

          <details className="group rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-inset)]/60">
            <summary className="px-3 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer select-none flex items-center gap-1.5 list-none [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-90" />
              <span>{t('trips.addDetails')}</span>
            </summary>
            <div className="px-3 pb-3 pt-1 space-y-3">
              <div>
                <FieldLabel htmlFor="trip-desc" hint={t('app.optional')}>
                  {t('trips.description')}
                </FieldLabel>
                <Textarea
                  id="trip-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('trips.descriptionPlaceholder')}
                />
              </div>
              <div>
                <FieldLabel htmlFor="trip-cover" hint={t('app.optional')}>
                  {t('trips.coverImage')}
                </FieldLabel>
                <label
                  htmlFor="trip-cover"
                  className="flex items-center gap-2 min-h-11 px-3 py-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-xs text-[var(--ink-secondary)] cursor-pointer hover:border-[var(--route-primary)] transition-colors"
                >
                  <ImagePlus className="h-4 w-4 text-[var(--route-primary)] shrink-0" />
                  <span className="truncate">
                    {newCoverFile ? newCoverFile.name : t('trips.uploadCover')}
                  </span>
                  <input
                    id="trip-cover"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setNewCoverFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>
          </details>
        </form>
      </Dialog>

      {editingTrip && (
        <EditTripDialog
          open={Boolean(editingTrip)}
          onOpenChange={(open) => {
            if (!open) setEditingTrip(null);
          }}
          trip={editingTrip}
          onSaved={(updated) => {
            void cacheTripForOffline(updated, false);
          }}
        />
      )}

      <ImageEditorModal
        open={Boolean(editingCoverFile)}
        file={editingCoverFile}
        onClose={() => {
          setEditingCoverFile(null);
          setEditingCoverTripId(null);
        }}
        onSave={handleSaveEditedCover}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setConfirmDelete(null);
        }}
        title={t('trips.deleteTrip')}
        description={t('trips.deleteConfirm', { title: confirmDelete?.title ?? '' })}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (confirmDelete) {
            deleteMutation.mutate(confirmDelete.id);
          }
        }}
      />
    </div>
  );
}
