import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CloudOff,
  Download,
  HardDriveDownload,
  ImagePlus,
  LogOut,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { invalidateAtlas } from '@/lib/atlasCache';
import {
  TEMP_STOP_PREFIX,
  applyAffectedDays,
  applyDayLegsUpdated,
  applyLegUpdated,
  applyStopCreated,
  applyStopUpdated,
  computeCrossDayTargetIndex,
  hasPendingLegs,
  isTempStopId,
  optimisticCreateStop,
  optimisticDeleteStop,
  optimisticReorderStop,
  optimisticUpdateStop,
} from '@/lib/tripCache';
import { useOptionalAuth } from '@/app/AuthContext';
import type {
  AnchorStopTimeUpdate,
  CreateStopRequest,
  DayKind,
  StopTimeUpdateItem,
  TripDayDto,
  TripDetailDto,
  TripStopDto,
  UpdateLegRequest,
  UpdateStopRequest,
} from '@/lib/types';
import { formatShortTime } from '@/lib/categories';
import {
  analyzeDaySchedule,
  computeDayCarryOver,
  isLegConflict,
  parseClockMinutes,
  type AnchorStopEdit,
  type DayReflowProposal,
  type LegScheduleStatus,
} from '@/lib/schedule';
import {
  cacheGroupPackingForOffline,
  cachePackingForOffline,
  cacheTripForOffline,
  getCachedTrip,
  isTripPinnedOffline,
  removeCachedTrip,
  unpinOfflineTrip,
} from '@/lib/offline';
import { getInitials, makeToastError } from '@/lib/formatters';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { keepsTripsOnPhone } from '@/lib/androidApp';
import { useCanReachTrips, usePhoneOffline } from '@/lib/connection';
import { useTemperatureUnit, useTripDayWeather } from '@/lib/weather';
import { formatDateRange, formatLocalDate, getAppLocale } from '@/i18n';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FullPageState,
  IconButton,
  Menu,
  MenuItem,
  MenuLink,
  MenuSeparator,
  Skeleton,
  buttonClass,
  useToast,
} from '@/components/ui';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { TripLayout, type ItineraryLayoutMode, type TripView } from '@/components/layout/TripLayout';
import { StopCard } from '@/components/timeline/StopCard';
import { DayHeader } from '@/components/timeline/DayHeader';
import { DayCarryOverStrip } from '@/components/timeline/DayCarryOverStrip';
import {
  AdjustTimesControl,
  AnchorAdjustPreviewDialog,
} from '@/components/timeline/AdjustTimesControl';
import { RouteConnector } from '@/components/timeline/RouteConnector';
import { QuickAddBar } from '@/components/timeline/QuickAddBar';
import { TripMap, type MapCameraState, type MapFocusTarget } from '@/components/map/TripMap';
import { useGoogleLegReroute } from '@/components/map/useGoogleLegReroute';
import { StopDetailDrawer } from '@/components/stops/StopDetailDrawer';
import { TicketsPanel } from '@/components/tickets/TicketsPanel';
import { NotesPanel } from '@/components/notes/NotesPanel';
import { PackingPanel } from '@/components/packing/PackingPanel';
import { groupPackingQueryKey } from '@/components/packing/useGroupPacking';
import { ShareDialog } from '@/components/sharing/ShareDialog';
import { OfflineLine } from '@/components/androidApp/OfflineHint';
import { SharingNeedsServerDialog } from '@/components/androidApp/SharingNeedsServerDialog';
import { EditTripDialog } from '@/components/trips/EditTripDialog';
import { ImageEditorModal } from '@/components/media/ImageEditorModal';
import { DayWeatherStrip, DayWeatherToggle } from '@/components/weather/WeatherWidgets';

const POINTER_DRAG_DISTANCE_PX = 6;
const TOUCH_LONG_PRESS_MS = 300;
const TOUCH_TOLERANCE_PX = 8;

function parseViewParam(raw: string | null): TripView {
  if (
    raw === 'map' ||
    raw === 'tickets' ||
    raw === 'notes' ||
    raw === 'packing' ||
    raw === 'itinerary'
  ) {
    return raw;
  }
  return 'itinerary';
}

export function TripWorkspace() {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useOptionalAuth();
  const { pushToast } = useToast();
  const online = useCanReachTrips();
  const phoneOffline = usePhoneOffline();
  const onPhone = keepsTripsOnPhone();
  const breakpoint = useBreakpoint();

  const toastError = useMemo(() => makeToastError(pushToast), [pushToast]);
  const toastRecalcError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 429) {
        pushToast({ title: t('legs.routingLimitReached'), tone: 'danger' });
        return;
      }
      toastError(err);
    },
    [pushToast, t, toastError]
  );

  const view: TripView = parseViewParam(searchParams.get('view'));
  const [layoutMode, setLayoutMode] = useState<ItineraryLayoutMode>(() =>
    breakpoint === 'desktop' ? 'split' : 'list'
  );
  const userChoseLayoutRef = useRef(false);

  // Sync natural default layout when switching between tablet & desktop unless user chose one
  useEffect(() => {
    if (userChoseLayoutRef.current) return;
    if (breakpoint === 'desktop') setLayoutMode('split');
    else if (breakpoint === 'tablet') setLayoutMode('list');
  }, [breakpoint]);

  const handleViewChange = (nextView: TripView) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextView === 'itinerary') {
          next.delete('view');
        } else {
          next.set('view', nextView);
        }
        return next;
      },
      { replace: true }
    );
  };

  const handleLayoutModeChange = (nextMode: ItineraryLayoutMode) => {
    userChoseLayoutRef.current = true;
    setLayoutMode(nextMode);
  };

  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [highlightedLegId, setHighlightedLegId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const mapFocusNonceRef = useRef(0);
  const focusStopOnMap = useCallback((stopId: string) => {
    setMapFocusTarget({ kind: 'stop', stopId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const focusLegOnMap = useCallback((legId: string) => {
    setMapFocusTarget({ kind: 'leg', legId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const [insertAtIndex, setInsertAtIndex] = useState<number | undefined>(undefined);
  const [addDayOpen, setAddDayOpen] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareDefaultTab, setShareDefaultTab] = useState<'people' | 'public'>('public');

  const [pinnedOffline, setPinnedOffline] = useState(false);
  const pinnedOfflineRef = useRef(false);
  pinnedOfflineRef.current = pinnedOffline;
  const inFlightStopMutationsRef = useRef(0);
  const hadOverlappingMutationsRef = useRef(false);
  const tempStopSeqRef = useRef(0);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const quickAddInputRef = useRef<HTMLInputElement | null>(null);
  const mapCameraRef = useRef<MapCameraState | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [confirmLeaveTrip, setConfirmLeaveTrip] = useState(false);
  const [anchorPreview, setAnchorPreview] = useState<{
    dayId: string;
    anchorEdit: AnchorStopEdit;
    proposal: DayReflowProposal;
  } | null>(null);
  const pendingCarryOverFocusStopIdRef = useRef<string | null>(null);

  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => api.config.get(),
    staleTime: 5 * 60_000,
  });

  const tripQuery = useQuery<TripDetailDto>({
    queryKey: ['trip', tripId],
    enabled: Boolean(tripId),
    refetchInterval: (query) =>
      online && hasPendingLegs(query.state.data) ? 1200 : false,
    queryFn: async () => {
      if (!tripId) throw new Error('Missing tripId');
      try {
        const fresh = await api.trips.get(tripId);
        if (await isTripPinnedOffline(tripId)) {
          void cacheTripForOffline(fresh, false);
        }
        return fresh;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401 || err.status === 403 || err.status === 404) {
            await removeCachedTrip(tripId);
            setPinnedOffline(false);
          }
          throw err;
        }
        const cached = await getCachedTrip(tripId);
        if (cached) return cached;
        throw err;
      }
    },
  });

  const trip = tripQuery.data;

  // Track offline pin status
  useEffect(() => {
    if (!tripId) return;
    isTripPinnedOffline(tripId).then(setPinnedOffline).catch(() => {});
  }, [tripId]);

  // Select initial active day
  useEffect(() => {
    if (!trip || trip.days.length === 0) return;
    if (!activeDayId || !trip.days.some((d) => d.id === activeDayId)) {
      setActiveDayId(trip.days[0].id);
    }
  }, [trip, activeDayId]);

  // Clear insert mode, focus target, and weather strip when switching days
  useEffect(() => {
    setInsertAtIndex(undefined);
    setWeatherExpanded(false);
    setAnchorPreview(null);
    if (pendingCarryOverFocusStopIdRef.current) {
      const targetStopId = pendingCarryOverFocusStopIdRef.current;
      pendingCarryOverFocusStopIdRef.current = null;
      focusStopOnMap(targetStopId);
    } else {
      setMapFocusTarget(null);
    }
  }, [activeDayId, focusStopOnMap]);

  const activeDay = useMemo(
    () => trip?.days.find((d) => d.id === activeDayId) ?? trip?.days[0],
    [trip, activeDayId]
  );

  const orderedDays = useMemo(
    () => [...(trip?.days ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [trip?.days]
  );

  const prevDayCarryOver = useMemo(() => {
    if (!activeDay) return null;
    const idx = orderedDays.findIndex((d) => d.id === activeDay.id);
    if (idx <= 0) return null;
    return computeDayCarryOver(orderedDays[idx - 1]);
  }, [orderedDays, activeDay]);

  const daySchedule = useMemo(
    () => (activeDay ? analyzeDaySchedule(activeDay, prevDayCarryOver) : null),
    [activeDay, prevDayCarryOver]
  );

  const timedStopCount = useMemo(
    () =>
      activeDay
        ? activeDay.stops.filter((s) => parseClockMinutes(s.startTime) !== null).length
        : 0,
    [activeDay]
  );

  const stopPairConflictByToStopId = useMemo(() => {
    const map = new Map<string, LegScheduleStatus>();
    if (!daySchedule) return map;
    for (const conflict of daySchedule.stopPairConflicts) {
      map.set(
        conflict.toStopId,
        conflict.kind === 'out-of-order'
          ? { kind: 'out-of-order' }
          : { kind: 'short', shortfallMinutes: conflict.shortfallMinutes ?? 0 }
      );
    }
    return map;
  }, [daySchedule]);

  const weatherEnabled = configQuery.data?.weatherEnabled ?? false;
  const distanceUnit = configQuery.data?.defaultUnits ?? 'km';
  const [tempUnit] = useTemperatureUnit(
    configQuery.data?.defaultTemperatureUnit ?? 'c'
  );
  const dayWeatherQuery = useTripDayWeather(tripId, activeDay, weatherEnabled);
  const dayWeather = dayWeatherQuery.data?.available
    ? dayWeatherQuery.data
    : undefined;

  const categoriesById = useMemo(
    () => new Map((trip?.categories ?? []).map((c) => [c.id, c])),
    [trip?.categories]
  );

  const selectedStop = useMemo(() => {
    if (!selectedStopId || !trip) return null;
    for (const d of trip.days) {
      const found = d.stops.find((s) => s.id === selectedStopId);
      if (found) return found;
    }
    return null;
  }, [selectedStopId, trip]);

  const readOnly = !online || trip?.role === 'Viewer';

  const patchTripCache = (updater: (current: TripDetailDto) => TripDetailDto) => {
    if (!tripId) return;
    const updated = queryClient.setQueryData<TripDetailDto>(
      ['trip', tripId],
      (current) => (current ? updater(current) : current)
    );
    if (updated && pinnedOfflineRef.current) {
      void cacheTripForOffline(updated, false);
    }
  };

  const beginOptimisticMutation = async (
    updater: (current: TripDetailDto) => TripDetailDto
  ) => {
    inFlightStopMutationsRef.current += 1;
    if (inFlightStopMutationsRef.current > 1) {
      hadOverlappingMutationsRef.current = true;
    }
    if (tripId) {
      await queryClient.cancelQueries({ queryKey: ['trip', tripId] });
    }
    const previous = tripId
      ? queryClient.getQueryData<TripDetailDto>(['trip', tripId])
      : undefined;
    patchTripCache(updater);
    return previous;
  };

  const rollbackOptimisticMutation = (previous: TripDetailDto | undefined) => {
    if (!tripId) return;
    if (inFlightStopMutationsRef.current <= 1 && !hadOverlappingMutationsRef.current && previous) {
      queryClient.setQueryData(['trip', tripId], previous);
      if (pinnedOfflineRef.current) {
        void cacheTripForOffline(previous, false);
      }
    } else {
      void queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
    }
  };

  const finishOptimisticMutation = () => {
    inFlightStopMutationsRef.current = Math.max(0, inFlightStopMutationsRef.current - 1);
    if (inFlightStopMutationsRef.current === 0 && hadOverlappingMutationsRef.current) {
      hadOverlappingMutationsRef.current = false;
      if (tripId) {
        void queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      }
    }
  };

  const refreshTrip = () => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] }),
      invalidateAtlas(queryClient, auth?.setAtlasWaiting),
      ...(tripId
        ? [queryClient.invalidateQueries({ queryKey: groupPackingQueryKey(tripId) })]
        : []),
    ]);
  };

  // Every mutation reports errors via makeToastError(pushToast).
  const createStopMutation = useMutation({
    mutationFn: ({ dayId, body }: { dayId: string; body: CreateStopRequest }) =>
      api.stops.create(tripId!, dayId, body),
    onMutate: async ({ dayId, body }) => {
      const tempId = `${TEMP_STOP_PREFIX}${++tempStopSeqRef.current}`;
      const previous = await beginOptimisticMutation((current) =>
        optimisticCreateStop(current, dayId, body, tempId)
      );
      return { previous, tempId };
    },
    onSuccess: (res, { dayId }, ctx) => {
      patchTripCache((current) =>
        applyStopCreated(current, dayId, ctx?.tempId, res.stop, res.recalculatedLegs)
      );
      if (ctx?.tempId && selectedStopId === ctx.tempId) {
        setSelectedStopId(res.stop.id);
      }
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
    },
    onError: (err, _vars, ctx) => {
      rollbackOptimisticMutation(ctx?.previous);
      toastError(err);
    },
    onSettled: () => finishOptimisticMutation(),
  });

  const updateStopMutation = useMutation({
    mutationFn: ({ stopId, body }: { stopId: string; body: UpdateStopRequest }) =>
      api.stops.update(tripId!, stopId, body),
    onMutate: async ({ stopId, body }) => {
      const previous = await beginOptimisticMutation((current) =>
        optimisticUpdateStop(current, stopId, body)
      );
      return { previous };
    },
    onSuccess: (res) => {
      patchTripCache((current) =>
        applyStopUpdated(current, res.stop, res.updatedStops, res.recalculatedLegs)
      );
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
    },
    onError: (err, _vars, ctx) => {
      rollbackOptimisticMutation(ctx?.previous);
      toastError(err);
    },
    onSettled: () => finishOptimisticMutation(),
  });

  const reorderStopMutation = useMutation({
    mutationFn: (body: { stopId: string; targetDayId: string; targetIndex: number }) =>
      api.stops.reorder(tripId!, body),
    onMutate: async ({ stopId, targetDayId, targetIndex }) => {
      const previous = await beginOptimisticMutation((current) =>
        optimisticReorderStop(current, stopId, targetDayId, targetIndex)
      );
      return { previous };
    },
    onSuccess: (res) => {
      patchTripCache((current) => applyAffectedDays(current, res.affectedDays));
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
    },
    onError: (err, _vars, ctx) => {
      rollbackOptimisticMutation(ctx?.previous);
      toastError(err);
    },
    onSettled: () => finishOptimisticMutation(),
  });

  const deleteStopMutation = useMutation({
    mutationFn: (stop: TripStopDto) => api.stops.delete(tripId!, stop.id),
    onMutate: async (stop) => {
      if (selectedStopId === stop.id) setSelectedStopId(null);
      const previous = await beginOptimisticMutation((current) =>
        optimisticDeleteStop(current, stop.id)
      );
      return { previous };
    },
    onSuccess: (res, deletedStop) => {
      patchTripCache((current) => applyAffectedDays(current, [res.affectedDay]));
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({
        title: t('timeline.stopDeleted', { title: deletedStop.title }),
        durationMs: 6000,
        actionLabel: t('app.undo'),
        onAction: () => {
          createStopMutation.mutate({
            dayId: deletedStop.tripDayId,
            body: {
              title: deletedStop.title,
              categoryId: deletedStop.categoryId,
              insertAtIndex: deletedStop.sortOrder,
              startTime: deletedStop.startTime,
              endTime: deletedStop.endTime,
              isTimeFixed: deletedStop.isTimeFixed,
              latitude: deletedStop.latitude,
              longitude: deletedStop.longitude,
              address: deletedStop.address,
              websiteUrl: deletedStop.websiteUrl,
              bookingRef: deletedStop.bookingRef,
              metadataJson: deletedStop.metadataJson,
              notes: deletedStop.notes,
              isPrivateNotes: deletedStop.isPrivateNotes,
            },
          });
        },
      });
    },
    onError: (err, _vars, ctx) => {
      rollbackOptimisticMutation(ctx?.previous);
      toastError(err);
    },
    onSettled: () => finishOptimisticMutation(),
  });

  const updateLegMutation = useMutation({
    mutationFn: ({ legId, body }: { legId: string; body: UpdateLegRequest }) =>
      api.legs.update(tripId!, legId, body),
    onSuccess: (updatedLeg) => {
      patchTripCache((current) => applyLegUpdated(current, updatedLeg));
    },
    onError: toastError,
  });

  const recalcDayMutation = useMutation({
    mutationFn: (dayId: string) => api.legs.recalculateDay(tripId!, dayId),
    onSuccess: (updatedLegs, dayId) => {
      patchTripCache((current) => applyDayLegsUpdated(current, dayId, updatedLegs));
    },
    onError: toastRecalcError,
  });

  const rerouteGoogleMutation = useMutation({
    mutationFn: (dayId: string) => api.legs.recalculateDay(tripId!, dayId, 'google'),
    onSuccess: (updatedLegs, dayId) => {
      patchTripCache((current) => applyDayLegsUpdated(current, dayId, updatedLegs));
    },
    onError: toastRecalcError,
  });
  useGoogleLegReroute({
    day: tripId ? activeDay : undefined,
    configLoaded: configQuery.data !== undefined,
    isGoogleMap: configQuery.data?.mapProvider === 'google',
    readOnly,
    reroute: rerouteGoogleMutation.mutate,
  });

  const createDayMutation = useMutation({
    mutationFn: (payload: { kind: DayKind; title: string; date?: string | null }) =>
      api.days.create(tripId!, payload),
    onSuccess: (created) => {
      refreshTrip();
      setActiveDayId(created.id);
    },
    onError: toastError,
  });

  const deleteDayMutation = useMutation({
    mutationFn: (dayId: string) => api.days.delete(tripId!, dayId),
    onSuccess: () => {
      setConfirmDeleteDay(null);
      refreshTrip();
    },
    onError: toastError,
  });

  const leaveTripMutation = useMutation({
    mutationFn: () => api.trips.leave(tripId!),
    onSuccess: async () => {
      setConfirmLeaveTrip(false);
      if (tripId) {
        await removeCachedTrip(tripId).catch(() => {});
        queryClient.removeQueries({ queryKey: ['trip', tripId] });
      }
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      void invalidateAtlas(queryClient, auth?.setAtlasWaiting);
      pushToast({ title: t('sharing.leftTrip') });
      navigate('/', { replace: true });
    },
    onError: toastError,
  });

  const applyScheduleReflow = async (
    day: TripDayDto,
    proposal: DayReflowProposal,
    anchorEdit?: AnchorStopEdit | null
  ) => {
    if (!tripId) return;
    const orderedStops = [...day.stops].sort((a, b) => a.sortOrder - b.sortOrder);
    const stopsById = new Map(orderedStops.map((s) => [s.id, s]));
    const expectedStopIds = orderedStops.map((s) => s.id);

    let anchorPayload: AnchorStopTimeUpdate | null = null;
    let prevAnchor: {
      stopId: string;
      startTime: string | null;
      endTime: string | null;
      isTimeFixed: boolean;
    } | null = null;

    if (anchorEdit) {
      const currentAnchor = stopsById.get(anchorEdit.stopId);
      if (!currentAnchor) return;
      anchorPayload = {
        stopId: currentAnchor.id,
        expectedRowVersion: currentAnchor.rowVersion,
        startTime: formatShortTime(anchorEdit.startTime) || null,
        endTime: formatShortTime(anchorEdit.endTime) || null,
        isTimeFixed: Boolean(anchorEdit.startTime && anchorEdit.isTimeFixed),
      };
      prevAnchor = {
        stopId: currentAnchor.id,
        startTime: formatShortTime(currentAnchor.startTime) || null,
        endTime: formatShortTime(currentAnchor.endTime) || null,
        isTimeFixed: Boolean(currentAnchor.startTime && currentAnchor.isTimeFixed),
      };
    }

    const updates: StopTimeUpdateItem[] = proposal.changes.map((c) => {
      const current = stopsById.get(c.stopId);
      return {
        stopId: c.stopId,
        expectedRowVersion: current?.rowVersion ?? c.rowVersion,
        startTime: formatShortTime(c.newStartTime) || null,
        endTime: formatShortTime(c.newEndTime) || null,
      };
    });

    const prevUpdates = proposal.changes.map((c) => ({
      stopId: c.stopId,
      startTime: formatShortTime(c.oldStartTime) || null,
      endTime: formatShortTime(c.oldEndTime) || null,
    }));

    if (!anchorPayload && updates.length === 0) return;

    try {
      const updatedDay = await api.days.batchUpdateTimes(tripId, day.id, {
        expectedStopIds,
        anchor: anchorPayload,
        updates,
      });
      patchTripCache((current) => applyAffectedDays(current, [updatedDay]));

      const updatedOrdered = [...updatedDay.stops].sort((a, b) => a.sortOrder - b.sortOrder);
      const updatedById = new Map(updatedOrdered.map((s) => [s.id, s]));
      const undoExpectedStopIds = updatedOrdered.map((s) => s.id);
      const undoAnchor: AnchorStopTimeUpdate | null = prevAnchor
        ? {
            stopId: prevAnchor.stopId,
            expectedRowVersion:
              updatedById.get(prevAnchor.stopId)?.rowVersion ?? 1,
            startTime: prevAnchor.startTime,
            endTime: prevAnchor.endTime,
            isTimeFixed: prevAnchor.isTimeFixed,
          }
        : null;
      const undoUpdates: StopTimeUpdateItem[] = prevUpdates.map((u) => ({
        stopId: u.stopId,
        expectedRowVersion: updatedById.get(u.stopId)?.rowVersion ?? 1,
        startTime: u.startTime,
        endTime: u.endTime,
      }));

      pushToast({
        title: t('timeline.timesAdjusted'),
        durationMs: 7000,
        actionLabel: t('app.undo'),
        onAction: () => {
          void (async () => {
            try {
              const revertedDay = await api.days.batchUpdateTimes(tripId, day.id, {
                expectedStopIds: undoExpectedStopIds,
                anchor: undoAnchor,
                updates: undoUpdates,
              });
              patchTripCache((current) => applyAffectedDays(current, [revertedDay]));
              pushToast({ title: t('timeline.timesReverted') });
            } catch (undoErr) {
              if (undoErr instanceof ApiError && undoErr.status === 409) {
                await refreshTrip();
                pushToast({
                  title: t('timeline.scheduleChangedReloaded'),
                  tone: 'danger',
                });
              } else {
                toastError(undoErr);
              }
            }
          })();
        },
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await refreshTrip();
        pushToast({
          title: t('timeline.scheduleChangedReloaded'),
          tone: 'danger',
        });
        return;
      }
      toastError(err);
    }
  };

  const handleSaveAndAdjustFollowing = async (
    anchorEdit: AnchorStopEdit,
    proposal: DayReflowProposal
  ) => {
    if (!activeDay) return;
    if (proposal.warnings.length > 0) {
      setAnchorPreview({ dayId: activeDay.id, anchorEdit, proposal });
      return;
    }
    await applyScheduleReflow(activeDay, proposal, anchorEdit);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: POINTER_DRAG_DISTANCE_PX } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: TOUCH_LONG_PRESS_MS, tolerance: TOUCH_TOLERANCE_PX },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (readOnly || !activeDay || !tripId) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const overId = String(over.id);
    const stopId = String(active.id);
    if (isTempStopId(stopId) || isTempStopId(overId)) return;

    // Dropped onto a day in the DayRail
    if (overId.startsWith('day-drop:')) {
      const targetDayId = overId.replace('day-drop:', '');
      if (targetDayId !== activeDay.id) {
        const targetDay = trip?.days.find((d) => d.id === targetDayId);
        const movingStop = activeDay.stops.find((s) => s.id === stopId);
        reorderStopMutation.mutate({
          stopId,
          targetDayId,
          targetIndex: movingStop
            ? computeCrossDayTargetIndex(movingStop, targetDay)
            : (targetDay?.stops.length ?? 0),
        });
      }
      return;
    }

    // Reordered within the active day
    const oldIndex = activeDay.stops.findIndex((s) => s.id === stopId);
    const newIndex = activeDay.stops.findIndex((s) => s.id === overId);
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      reorderStopMutation.mutate({
        stopId,
        targetDayId: activeDay.id,
        targetIndex: newIndex,
      });
    }
  };

  const toggleOfflinePin = async () => {
    if (!trip) return;
    try {
      if (pinnedOffline) {
        await unpinOfflineTrip(trip.id);
        setPinnedOffline(false);
      } else {
        await cacheTripForOffline(trip, true);
        try {
          const packingList = await api.packing.get(trip.id);
          await cachePackingForOffline(trip.id, packingList);
        } catch {
          // Best effort: pinning the trip succeeds even if fetching the packing list fails.
        }
        if (trip.members.length > 1) {
          try {
            const groupCard = await api.packing.group.get(trip.id);
            await cacheGroupPackingForOffline(trip.id, groupCard);
          } catch {
            // Best effort: pinning the trip succeeds even if fetching the group packing card fails.
          }
        }
        setPinnedOffline(true);
        pushToast({ title: t('app.offlineReady') });
      }
    } catch (err) {
      toastError(err);
    }
  };

  const handleSaveTripCover = async (blob: Blob, fileName: string) => {
    if (!trip) return;
    try {
      const uploaded = await api.attachments.upload(trip.id, {
        ownerType: 'Trip',
        ownerId: trip.id,
        kind: 'Image',
        label: fileName,
        file: blob,
        fileName,
      });
      await api.trips.update(trip.id, { coverAttachmentId: uploaded.id });
      refreshTrip();
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      pushToast({ title: t('trips.coverUpdated') });
    } catch (err) {
      toastError(err);
    } finally {
      setCoverFile(null);
    }
  };

  const openShareDialog = (tab: 'people' | 'public') => {
    setShareDefaultTab(tab);
    setShareOpen(true);
  };

  if (tripQuery.isLoading) {
    return (
      <div className="h-[100dvh] flex flex-col bg-[var(--canvas)] overflow-hidden">
        <AppHeader
          leading={
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-8" />
              <Skeleton className="h-5 w-40" />
            </div>
          }
          trailing={<Skeleton className="h-8 w-24" />}
        />
        <div className="flex-1 p-6 max-w-3xl w-full mx-auto space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (tripQuery.isError || !trip) {
    return (
      <FullPageState
        header={
          <AppHeader
            leading={<BrandMark to="/" />}
            trailing={<SettingsMenu showLogout />}
          />
        }
        icon={<AlertCircle className="h-8 w-8 text-[var(--danger-ink)]" />}
        title={t('app.loadFailed')}
        description={t('app.errorGeneric')}
        action={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button variant="primary" onClick={() => void tripQuery.refetch()}>
              {t('app.retry')}
            </Button>
            <Link to="/" className={buttonClass('secondary', 'md')}>
              <ArrowLeft className="h-4 w-4" />
              {t('app.backToTrips')}
            </Link>
          </div>
        }
      />
    );
  }

  const locale = getAppLocale();
  const dateRangeLabel = formatDateRange(trip.startDate, trip.endDate, locale);
  const activeDayDateLabel = activeDay?.date
    ? formatLocalDate(activeDay.date, locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : '';

  const canEditTrip = trip.role === 'Owner' || trip.role === 'Editor';
  const visibleMembers = trip.members.slice(0, 3);
  const extraMemberCount = Math.max(0, trip.members.length - visibleMembers.length);

  const headerLeading = (
    <div className="flex items-center gap-1.5 min-w-0">
      <Link
        to="/"
        className={buttonClass('ghost', 'icon', 'shrink-0 -ms-1')}
        aria-label={t('app.backToTrips')}
        title={t('app.backToTrips')}
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>
      {canEditTrip ? (
        <div className="min-w-0">
          <h1 className="sr-only">{trip.title}</h1>
          <button
            type="button"
            disabled={!online}
            onClick={() => setEditOpen(true)}
            aria-label={`${trip.title}: ${t('trips.editDetails')}`}
            title={!online ? t('app.offlineReadOnly') : t('trips.editDetails')}
            className="group max-w-full min-w-0 text-start px-2 py-1 -mx-1 rounded-[var(--radius-control)] atlas-interactive cursor-pointer disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-primary)]"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] truncate leading-tight">
                {trip.title}
              </span>
              {online && (
                <Pencil
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              )}
            </span>
            {dateRangeLabel && (
              <span className="hidden sm:block text-xs text-[var(--ink-muted)] font-numeric truncate leading-tight mt-0.5">
                {dateRangeLabel}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div className="min-w-0">
          <h1 className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] truncate leading-tight">
            {trip.title}
          </h1>
          {dateRangeLabel && (
            <p className="hidden sm:block text-xs text-[var(--ink-muted)] font-numeric truncate leading-tight mt-0.5">
              {dateRangeLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const headerTrailing = (
    <>
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) setCoverFile(file);
          e.target.value = '';
        }}
      />

      {trip.members.length > 0 && !onPhone && (
        <button
          type="button"
          disabled={!online}
          onClick={() => openShareDialog('people')}
          aria-label={t('timeline.members')}
          title={!online ? t('app.offlineReadOnly') : t('timeline.members')}
          className="hidden sm:inline-flex items-center -space-x-1.5 rtl:space-x-reverse px-1 py-1 rounded-[var(--radius-pill)] atlas-interactive cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {visibleMembers.map((member) => (
            <span
              key={member.userId}
              className="h-7 w-7 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] ring-2 ring-[var(--surface)] text-xs font-semibold font-numeric inline-flex items-center justify-center shrink-0"
              title={member.displayName}
            >
              {getInitials(member.displayName)}
            </span>
          ))}
          {extraMemberCount > 0 && (
            <span className="h-7 min-w-7 px-1.5 rounded-full bg-[var(--surface-inset)] text-[var(--ink-secondary)] ring-2 ring-[var(--surface)] text-xs font-semibold font-numeric inline-flex items-center justify-center shrink-0">
              +{extraMemberCount}
            </span>
          )}
        </button>
      )}

      {breakpoint === 'phone' ? (
        <IconButton
          variant="ghost"
          disabled={!online}
          onClick={() => openShareDialog(trip.role === 'Owner' ? 'public' : 'people')}
          aria-label={t('timeline.share')}
          title={!online ? t('app.offlineReadOnly') : t('timeline.share')}
        >
          <Share2 className="h-4 w-4" />
        </IconButton>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          disabled={!online}
          onClick={() => openShareDialog(trip.role === 'Owner' ? 'public' : 'people')}
          title={!online ? t('app.offlineReadOnly') : t('timeline.share')}
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{t('timeline.share')}</span>
        </Button>
      )}

      <Menu
        align="end"
        trigger={
          <IconButton
            variant="ghost"
            aria-label={t('timeline.moreActions')}
            title={t('timeline.moreActions')}
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        }
      >
        {canEditTrip && (
          <MenuItem disabled={!online} onSelect={() => setEditOpen(true)}>
            <Pencil className="h-4 w-4 text-[var(--ink-secondary)]" />
            <span>{t('trips.editDetails')}</span>
          </MenuItem>
        )}
        {!readOnly && (
          <MenuItem onSelect={() => coverInputRef.current?.click()}>
            <ImagePlus className="h-4 w-4 text-[var(--ink-secondary)]" />
            <span>
              {trip.coverAttachmentId
                ? t('trips.changeCover')
                : t('trips.uploadCover')}
            </span>
          </MenuItem>
        )}
        {!onPhone && (
          <MenuItem onSelect={() => void toggleOfflinePin()}>
            <HardDriveDownload className="h-4 w-4 text-[var(--ink-secondary)]" />
            <span className="flex-1">{t('app.keepOffline')}</span>
            {pinnedOffline && (
              <span
                aria-label={t('app.offlineReady')}
                className="h-2 w-2 rounded-full bg-[var(--route-primary)] shrink-0"
              />
            )}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuLink href={api.trips.exportUrl(trip.id)} download>
          <Download className="h-4 w-4 text-[var(--ink-secondary)]" />
          <span>{t('trips.exportZip')}</span>
        </MenuLink>
        {trip.role !== 'Owner' && (
          <>
            <MenuSeparator />
            <MenuItem
              tone="danger"
              disabled={!online}
              onSelect={() => setConfirmLeaveTrip(true)}
            >
              <LogOut className="h-4 w-4" />
              <span>{t('sharing.leaveTrip')}</span>
            </MenuItem>
          </>
        )}
      </Menu>

      <SettingsMenu showLogout />
    </>
  );

  const renderTimeline = (layoutToggle: React.ReactNode | null) => (
    <div className="flex flex-col h-full min-h-0 min-w-0 bg-[var(--canvas)]">
      {activeDay && (
        <>
          <DayHeader
            title={activeDay.title}
            dateLabel={activeDayDateLabel}
            stopsLabel={t('trips.stopsCount', { count: activeDay.stops.length })}
            weatherToggle={
              dayWeather?.daySummary ? (
                <DayWeatherToggle
                  summary={dayWeather.daySummary}
                  tempUnit={tempUnit}
                  expanded={weatherExpanded}
                  controlsId={`day-weather-strip-${activeDay.id}`}
                  onToggle={() => setWeatherExpanded((prev) => !prev)}
                  compact
                />
              ) : phoneOffline && dayWeatherQuery.isEnabled ? (
                <OfflineLine>{t('androidApp.offline.weather')}</OfflineLine>
              ) : undefined
            }
            actions={
              !readOnly && (activeDay.stops.length > 1 || trip.days.length > 1) ? (
                <>
                  {activeDay.stops.length > 1 && (
                    <IconButton
                      variant="ghost"
                      className="h-8 w-8 sm:h-7 sm:w-7 coarse:h-9 coarse:w-9"
                      disabled={recalcDayMutation.isPending}
                      onClick={() => recalcDayMutation.mutate(activeDay.id)}
                      title={t('legs.recalculateAll')}
                      aria-label={t('legs.recalculateAll')}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${recalcDayMutation.isPending ? 'animate-spin' : ''}`}
                      />
                    </IconButton>
                  )}
                  {trip.days.length > 1 && (
                    <IconButton
                      variant="ghost"
                      className="h-8 w-8 sm:h-7 sm:w-7 coarse:h-9 coarse:w-9 text-[var(--ink-muted)] hover:text-[var(--danger-ink)]"
                      onClick={() =>
                        setConfirmDeleteDay({ id: activeDay.id, title: activeDay.title })
                      }
                      title={t('days.deleteDay')}
                      aria-label={t('days.deleteDay')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                </>
              ) : undefined
            }
            layoutToggle={layoutToggle}
            statusBar={
              daySchedule &&
              (daySchedule.conflictCount > 0 ||
                (daySchedule.hasPendingRoutes && timedStopCount >= 2)) ? (
                <AdjustTimesControl
                  day={activeDay}
                  prevDayCarryOver={prevDayCarryOver}
                  conflictCount={daySchedule.conflictCount}
                  hasPendingRoutes={daySchedule.hasPendingRoutes}
                  canAdjustTimes={canEditTrip}
                  adjustDisabledOffline={!online}
                  onApply={(proposal) => applyScheduleReflow(activeDay, proposal)}
                />
              ) : undefined
            }
          />

          {weatherExpanded && dayWeather?.daySummary && (
            <DayWeatherStrip
              id={`day-weather-strip-${activeDay.id}`}
              summary={dayWeather.daySummary}
              tempUnit={tempUnit}
              fetchedAt={dayWeather.fetchedAt}
            />
          )}
        </>
      )}

      <div className="flex-1 overflow-y-auto atlas-scroll p-3.5 sm:p-4">
        {trip.days.length === 0 ? (
          <EmptyState
            icon={<Calendar className="h-6 w-6" />}
            title={t('sharing.noDaysAvailable')}
            action={
              !readOnly ? (
                <Button variant="primary" onClick={() => setAddDayOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {t('days.addDay')}
                </Button>
              ) : undefined
            }
          />
        ) : !activeDay || activeDay.stops.length === 0 ? (
          <div className="space-y-3">
            {prevDayCarryOver && (
              <DayCarryOverStrip
                carryOver={prevDayCarryOver}
                status={daySchedule?.carryOverStatus}
                showScheduleStatus
                hasStops={false}
                onJumpToSource={(dayId, stopId) => {
                  pendingCarryOverFocusStopIdRef.current = stopId;
                  setActiveDayId(dayId);
                  setSelectedStopId(stopId);
                }}
              />
            )}
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title={t('days.emptyDay')}
              description={t('days.emptyDayHint')}
              action={
                !readOnly ? (
                  <Button
                    variant="primary"
                    onClick={() => quickAddInputRef.current?.focus()}
                  >
                    <Plus className="h-4 w-4" />
                    {t('timeline.emptyDayCta')}
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <SortableContext
            items={activeDay.stops.map((s) => s.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-0">
              {prevDayCarryOver && (
                <DayCarryOverStrip
                  carryOver={prevDayCarryOver}
                  status={daySchedule?.carryOverStatus}
                  showScheduleStatus
                  hasStops={activeDay.stops.length > 0}
                  onJumpToSource={(dayId, stopId) => {
                    pendingCarryOverFocusStopIdRef.current = stopId;
                    setActiveDayId(dayId);
                    setSelectedStopId(stopId);
                  }}
                />
              )}
              {activeDay.stops.map((stop, idx) => {
                const nextStop = activeDay.stops[idx + 1];
                const leg = nextStop
                  ? activeDay.legs.find(
                      (l) => l.fromStopId === stop.id && l.toStopId === nextStop.id
                    )
                  : undefined;
                const directLegStatus =
                  leg && daySchedule ? daySchedule.legStatuses[leg.id] : undefined;
                const pairConflict = nextStop
                  ? stopPairConflictByToStopId.get(nextStop.id)
                  : undefined;
                const connectorScheduleStatus = isLegConflict(directLegStatus)
                  ? directLegStatus
                  : (pairConflict ?? directLegStatus ?? null);

                return (
                  <React.Fragment key={stop.id}>
                    <StopCard
                      stop={stop}
                      index={idx}
                      isFirst={idx === 0 && !prevDayCarryOver}
                      isLast={idx === activeDay.stops.length - 1}
                      category={
                        stop.categoryId ? categoriesById.get(stop.categoryId) : undefined
                      }
                      day={activeDay}
                      prevDayCarryOver={prevDayCarryOver}
                      openingWarning={daySchedule?.stopOpeningWarnings[stop.id] ?? null}
                      showScheduleStatus
                      days={trip.days}
                      selected={stop.id === selectedStopId}
                      readOnly={readOnly}
                      weather={dayWeather?.stops[stop.id]}
                      tempUnit={tempUnit}
                      onSelect={() => {
                        setSelectedStopId(stop.id);
                        focusStopOnMap(stop.id);
                      }}
                      onUpdateTime={async (
                        stopId,
                        startTime,
                        endTime,
                        isTimeFixed
                      ) => {
                        await updateStopMutation.mutateAsync({
                          stopId,
                          body: { startTime, endTime, isTimeFixed },
                        });
                      }}
                      onSaveAndAdjustFollowing={handleSaveAndAdjustFollowing}
                      onMoveToDay={(stopId, targetDayId) => {
                        const targetDay = trip.days.find((d) => d.id === targetDayId);
                        const movingStop = activeDay.stops.find((s) => s.id === stopId);
                        reorderStopMutation.mutate({
                          stopId,
                          targetDayId,
                          targetIndex: movingStop
                            ? computeCrossDayTargetIndex(movingStop, targetDay)
                            : (targetDay?.stops.length ?? 0),
                        });
                      }}
                      onDelete={(s) => deleteStopMutation.mutate(s)}
                    />
                    {nextStop && (
                      <RouteConnector
                        leg={leg}
                        unit={configQuery.data?.defaultUnits ?? 'km'}
                        readOnly={readOnly}
                        highlighted={leg?.id === highlightedLegId}
                        supportsTransit={
                          configQuery.data?.transitRoutingEnabled ??
                          configQuery.data?.routingProvider === 'google'
                        }
                        scheduleStatus={connectorScheduleStatus}
                        showScheduleStatus
                        onHighlight={setHighlightedLegId}
                        onFocusLeg={focusLegOnMap}
                        onUpdateLeg={async (legId, body) => {
                          await updateLegMutation.mutateAsync({ legId, body });
                        }}
                        onInsertStopBetween={() => setInsertAtIndex(idx + 1)}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </SortableContext>
        )}
      </div>

      {!readOnly && activeDay && (
        <QuickAddBar
          inputRef={quickAddInputRef}
          categories={trip.categories}
          geocodingProvider={configQuery.data?.geocodingProvider}
          disabled={readOnly}
          insertAtIndex={insertAtIndex}
          onCancelInsert={() => setInsertAtIndex(undefined)}
          onCreateStop={async (body) => {
            await createStopMutation.mutateAsync({ dayId: activeDay.id, body });
          }}
        />
      )}
    </div>
  );

  const renderMap = ({ showSearch }: { showSearch: boolean }) => (
    <TripMap
      config={configQuery.data}
      stops={activeDay?.stops ?? []}
      legs={activeDay?.legs ?? []}
      categories={trip.categories}
      selectedStopId={selectedStopId}
      highlightedLegId={highlightedLegId}
      focusTarget={mapFocusTarget}
      readOnly={readOnly}
      showSearch={showSearch}
      activeDayTitle={activeDay?.title}
      cameraRef={mapCameraRef}
      onSelectStop={(id) => {
        setSelectedStopId(id);
        focusStopOnMap(id);
      }}
      onSelectLeg={(legId) => {
        setHighlightedLegId(legId);
        focusLegOnMap(legId);
      }}
      onAddStopAtCoords={
        activeDay && !readOnly
          ? (payload) => {
              createStopMutation.mutate({
                dayId: activeDay.id,
                body: {
                  title: payload.title,
                  latitude: payload.latitude,
                  longitude: payload.longitude,
                  address: payload.address,
                },
              });
            }
          : undefined
      }
    />
  );

  const renderTickets = () => (
    <TicketsPanel
      trip={trip}
      selectedDayId={activeDay?.id ?? null}
      readOnly={readOnly}
    />
  );

  const renderNotes = () => (
    <NotesPanel
      trip={trip}
      selectedDayId={activeDay?.id ?? null}
      readOnly={readOnly}
    />
  );

  const renderPacking = () => (
    <PackingPanel
      tripId={trip.id}
      tripTitle={trip.title}
      memberCount={trip.members.length}
      canDeleteAny={trip.role === 'Owner' || trip.role === 'Editor'}
    />
  );

  const offlineBanner = !online ? (
    <div className="px-3 py-1.5 bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] text-xs font-medium flex items-center justify-center gap-1.5 shrink-0">
      <CloudOff className="h-3.5 w-3.5 shrink-0" />
      <span>{t('app.offlineBanner')}</span>
    </div>
  ) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <TripLayout
        readOnly={readOnly}
        view={view}
        onViewChange={handleViewChange}
        layoutMode={layoutMode}
        onLayoutModeChange={handleLayoutModeChange}
        days={trip.days}
        activeDay={activeDay}
        activeDayId={activeDay?.id ?? null}
        onSelectDay={setActiveDayId}
        onAddDay={async (payload) => {
          await createDayMutation.mutateAsync(payload);
        }}
        onRequestDeleteDay={(day) =>
          setConfirmDeleteDay({ id: day.id, title: day.title })
        }
        addDayOpen={addDayOpen}
        onAddDayOpenChange={setAddDayOpen}
        banner={offlineBanner}
        headerLeading={headerLeading}
        headerTrailing={headerTrailing}
        renderTimeline={renderTimeline}
        renderMap={renderMap}
        renderTickets={renderTickets}
        renderNotes={renderNotes}
        renderPacking={renderPacking}
      />

      <StopDetailDrawer
        open={Boolean(selectedStop)}
        onOpenChange={(open) => {
          if (!open) setSelectedStopId(null);
        }}
        tripId={trip.id}
        stop={selectedStop}
        categories={trip.categories}
        readOnly={readOnly}
        weather={selectedStop ? dayWeather?.stops[selectedStop.id] : undefined}
        weatherFetchedAt={dayWeather?.fetchedAt}
        tempUnit={tempUnit}
        distanceUnit={distanceUnit}
        onSaveStop={async (stopId, body) => {
          await updateStopMutation.mutateAsync({ stopId, body });
        }}
        onDeleteStop={(stop) => {
          deleteStopMutation.mutate(stop);
        }}
        onCreateCategory={async (body) => {
          try {
            const cat = await api.categories.create(trip.id, body);
            refreshTrip();
            return cat;
          } catch (err) {
            toastError(err);
            throw err;
          }
        }}
        onUploadAttachment={async (params) => {
          try {
            await api.attachments.upload(trip.id, {
              ownerType: 'Stop',
              ownerId: params.stopId,
              kind: params.kind,
              label: params.label,
              bookingCode: params.bookingCode,
              file: params.file,
              fileName: params.fileName,
              externalUrl: params.externalUrl,
            });
            refreshTrip();
          } catch (err) {
            toastError(err);
            throw err;
          }
        }}
        onDeleteAttachment={async (attachmentId) => {
          try {
            await api.attachments.delete(trip.id, attachmentId);
            refreshTrip();
          } catch (err) {
            toastError(err);
            throw err;
          }
        }}
      />

      <AnchorAdjustPreviewDialog
        open={Boolean(anchorPreview)}
        onOpenChange={(open) => {
          if (!open) setAnchorPreview(null);
        }}
        anchorEdit={anchorPreview?.anchorEdit ?? null}
        anchorStop={
          anchorPreview
            ? (trip.days
                .find((d) => d.id === anchorPreview.dayId)
                ?.stops.find((s) => s.id === anchorPreview.anchorEdit.stopId) ?? null)
            : null
        }
        proposal={anchorPreview?.proposal ?? null}
        onApply={async () => {
          if (!anchorPreview) return;
          const targetDay = trip.days.find((d) => d.id === anchorPreview.dayId);
          if (!targetDay) return;
          await applyScheduleReflow(
            targetDay,
            anchorPreview.proposal,
            anchorPreview.anchorEdit
          );
        }}
      />

      <EditTripDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        trip={trip}
        onSaved={(updated) => {
          if (pinnedOffline) {
            void cacheTripForOffline(updated, false);
          }
        }}
      />

      {onPhone ? (
        <SharingNeedsServerDialog tripId={trip.id} open={shareOpen} onOpenChange={setShareOpen} />
      ) : (
        <ShareDialog
          tripId={trip.id}
          tripTitle={trip.title}
          open={shareOpen}
          onOpenChange={setShareOpen}
          defaultTab={shareDefaultTab}
          trip={trip}
          members={trip.members}
          isOwner={trip.role === 'Owner'}
          onChanged={refreshTrip}
          onLeftTrip={() => navigate('/', { replace: true })}
        />
      )}

      <ImageEditorModal
        open={Boolean(coverFile)}
        file={coverFile}
        onClose={() => setCoverFile(null)}
        onSave={handleSaveTripCover}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteDay)}
        onOpenChange={(open) => {
          if (!open && !deleteDayMutation.isPending) {
            setConfirmDeleteDay(null);
          }
        }}
        title={t('days.deleteDay')}
        description={t('days.deleteDayConfirm', {
          title: confirmDeleteDay?.title ?? '',
        })}
        confirmLabel={t('app.delete')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={deleteDayMutation.isPending}
        onConfirm={() => {
          if (!confirmDeleteDay || deleteDayMutation.isPending) return;
          deleteDayMutation.mutate(confirmDeleteDay.id);
        }}
      />
      <ConfirmDialog
        open={confirmLeaveTrip}
        onOpenChange={(open) => {
          if (!open && !leaveTripMutation.isPending) setConfirmLeaveTrip(false);
        }}
        title={t('sharing.leaveTrip')}
        description={t('sharing.confirmLeaveTrip')}
        confirmLabel={t('sharing.leaveTrip')}
        cancelLabel={t('app.cancel')}
        tone="danger"
        loading={leaveTripMutation.isPending}
        onConfirm={() => {
          if (!leaveTripMutation.isPending) {
            leaveTripMutation.mutate();
          }
        }}
      />
    </DndContext>
  );
}
