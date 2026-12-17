import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import { useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type {
  AttachmentDto,
  JournalChapterDto,
  JournalChapterStateDto,
  JournalResponseDto,
  JournalTripDto,
} from '@/lib/types';
import {
  type BookDesignState,
  type JournalBookCoverDto,
  type LegacyJournalResponse,
  type SaveJournalCoverRequest,
  type HardcoverDesign,
  type Page1AuthorDesign,
  type Page2IndexDesign,
  loadStoredBookDesign,
  persistStoredBookDesign,
  toServerCoverRequest,
} from './bookDesign';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './canvasTransform';
import {
  createDefaultElement,
  MAX_ELEMENTS_PER_PAGE,
  parseJournalDocument,
  serializeJournalDocument,
  type JournalDocumentV1,
  type JournalElement,
  type NoteVariant,
  type StickyColor,
} from './journalDocument';
import { buildFallbackChapterDocument } from './journalPagination';

// The /journal/cover endpoint is gone (the book document replaced it); the old cover editor keeps compiling until it is deleted.
function saveLegacyCover(_body: SaveJournalCoverRequest): Promise<JournalBookCoverDto> {
  return Promise.reject(new Error('The journal cover endpoint was removed.'));
}

export type JournalSaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export interface JournalConflictState {
  latestChapter: JournalChapterDto;
  message: string;
}

export interface PhotoUploadOwner {
  ownerType: 'Trip' | 'Day';
  ownerId: string;
}

export const JOURNAL_QUERY_KEY = ['atlas', 'journal'] as const;
const CHAPTER_DEBOUNCE_MS = 800;
const SAVED_BADGE_MS = 2200;
const EMPTY_TRIPS: readonly JournalTripDto[] = [];
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|heic|heif|bmp)$/i;

function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXT_RE.test(file.name);
}

function stripFileExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) return trimmed;
  return trimmed.slice(0, dotIdx).trim();
}

function resolveBaseDocument(trip: JournalTripDto): JournalDocumentV1 {
  const raw = trip.activeChapter?.documentJson;
  if (raw && raw.trim().length > 0) {
    const parsed = parseJournalDocument(raw);
    if (parsed.pages.length > 0) return parsed;
  }
  return buildFallbackChapterDocument(trip);
}

export interface UpdateDocumentOptions {
  recordHistory?: boolean;
  immediate?: boolean;
}

export interface UseJournalResult {
  journal: JournalResponseDto | undefined;
  trips: readonly JournalTripDto[];
  bookDesign: BookDesignState;
  isSavingCover: boolean;
  updateCoverDesign: (patch: Partial<HardcoverDesign>) => void;
  updatePage1Design: (updater: (prev: Page1AuthorDesign) => Page1AuthorDesign) => void;
  updatePage2Design: (updater: (prev: Page2IndexDesign) => Page2IndexDesign) => void;
  scratchedCount: number;
  underFoilCount: number;
  documentOverrides: ReadonlyMap<string, JournalDocumentV1>;
  saveStatusByTrip: ReadonlyMap<string, JournalSaveStatus>;
  conflictByTrip: ReadonlyMap<string, JournalConflictState>;
  uploadingTripId: string | null;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  getDocument: (trip: JournalTripDto) => JournalDocumentV1;
  updateDocument: (
    tripId: string,
    updater: (doc: JournalDocumentV1) => JournalDocumentV1,
    options?: UpdateDocumentOptions
  ) => void;
  commitHistorySnapshot: (tripId: string, beforeDoc: JournalDocumentV1) => void;
  undo: (tripId: string) => void;
  redo: (tripId: string) => void;
  canUndoTrip: (tripId: string) => boolean;
  canRedoTrip: (tripId: string) => boolean;
  flushChapter: (tripId: string) => void;
  flushAllChapters: () => void;
  resolveConflictLoadLatest: (tripId: string) => void;
  resolveConflictOverwrite: (tripId: string) => void;
  updateSettings: (tripId: string, sharedJournalEnabled: boolean) => Promise<void>;
  updateMembership: (tripId: string, useSharedJournal: boolean) => Promise<void>;
  uploadPhoto: (
    tripId: string,
    file: File,
    owner?: PhotoUploadOwner
  ) => Promise<AttachmentDto | null>;
  uploadPhotos: (
    tripId: string,
    files: File[],
    owner?: PhotoUploadOwner
  ) => Promise<AttachmentDto[]>;
  addQuickNote: (
    tripId: string,
    pageId: string | null,
    text: string,
    title?: string,
    options?: { x?: number; y?: number; variant?: NoteVariant; stickyColor?: StickyColor }
  ) => JournalElement | null;
  addQuickPhoto: (
    tripId: string,
    pageId: string | null,
    attachmentId: string,
    caption?: string,
    options?: { x?: number; y?: number }
  ) => JournalElement | null;
}

export function useJournal(): UseJournalResult {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;

  const journalQuery = useQuery({
    queryKey: JOURNAL_QUERY_KEY,
    queryFn: () => api.atlas.journal(),
    staleTime: 0,
  });

  const trips = journalQuery.data?.trips ?? EMPTY_TRIPS;
  const tripsRef = useRef<readonly JournalTripDto[]>(trips);
  tripsRef.current = trips;

  const [historyByTrip, setHistoryByTrip] = useState<
    Map<string, HistoryState<JournalDocumentV1>>
  >(() => new Map());
  const [saveStatusByTrip, setSaveStatusByTrip] = useState<
    Map<string, JournalSaveStatus>
  >(() => new Map());
  const [conflictByTrip, setConflictByTrip] = useState<
    Map<string, JournalConflictState>
  >(() => new Map());
  const [uploadingTripId, setUploadingTripId] = useState<string | null>(null);
  const [isSavingCover, setIsSavingCover] = useState(false);

  const [bookDesign, setBookDesign] = useState<BookDesignState>(() =>
    loadStoredBookDesign(
      (journalQuery.data as LegacyJournalResponse | undefined)?.cover,
      userId
    )
  );
  const hydratedServerCoverRef = useRef(false);
  const coverSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!journalQuery.data) return;
    if (hydratedServerCoverRef.current) return;
    hydratedServerCoverRef.current = true;
    setBookDesign(loadStoredBookDesign(
        (journalQuery.data as LegacyJournalResponse).cover,
        userId
      ));
  }, [journalQuery.data, userId]);

  const historyByTripRef = useRef(historyByTrip);
  historyByTripRef.current = historyByTrip;

  const dirtyTripsRef = useRef<Set<string>>(new Set());
  const inFlightTripIdsRef = useRef<Set<string>>(new Set());
  const localVersionRef = useRef<Map<string, number>>(new Map());
  const revisionOverrideRef = useRef<Map<string, number>>(new Map());
  const debounceTimersRef = useRef<Map<string, number>>(new Map());
  const savedBadgeTimersRef = useRef<Map<string, number>>(new Map());
  const unmountedRef = useRef(false);

  const documentOverrides = useMemo(() => {
    const map = new Map<string, JournalDocumentV1>();
    for (const [tripId, hist] of historyByTrip) {
      map.set(tripId, hist.present);
    }
    return map;
  }, [historyByTrip]);

  const clearDebounceTimer = useCallback((tripId: string) => {
    const timer = debounceTimersRef.current.get(tripId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      debounceTimersRef.current.delete(tripId);
    }
  }, []);

  const clearSavedBadgeTimer = useCallback((tripId: string) => {
    const timer = savedBadgeTimersRef.current.get(tripId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      savedBadgeTimersRef.current.delete(tripId);
    }
  }, []);

  const setTripStatus = useCallback((tripId: string, status: JournalSaveStatus) => {
    if (unmountedRef.current) return;
    setSaveStatusByTrip((prev) => {
      if (prev.get(tripId) === status) return prev;
      const next = new Map(prev);
      if (status === 'idle') {
        next.delete(tripId);
      } else {
        next.set(tripId, status);
      }
      return next;
    });
  }, []);

  const getDocument = useCallback((trip: JournalTripDto): JournalDocumentV1 => {
    const hist = historyByTripRef.current.get(trip.tripId);
    if (hist) return hist.present;
    return resolveBaseDocument(trip);
  }, []);

  const persistChapter = useCallback(
    (tripId: string) => {
      clearDebounceTimer(tripId);
      if (!dirtyTripsRef.current.has(tripId)) return;
      if (inFlightTripIdsRef.current.has(tripId)) return;

      const trip = tripsRef.current.find((tr) => tr.tripId === tripId);
      const chapter = trip?.activeChapter;
      const hist = historyByTripRef.current.get(tripId);
      if (!trip || !chapter || !chapter.canEdit || !hist) {
        dirtyTripsRef.current.delete(tripId);
        return;
      }

      const version = localVersionRef.current.get(tripId) ?? 0;
      const expectedRevision =
        revisionOverrideRef.current.get(tripId) ?? chapter.revision;
      const documentJson = serializeJournalDocument(hist.present);

      dirtyTripsRef.current.delete(tripId);
      inFlightTripIdsRef.current.add(tripId);
      clearSavedBadgeTimer(tripId);
      setTripStatus(tripId, 'saving');

      void (async () => {
        try {
          await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
          const updated = await api.atlas.saveJournalChapter(tripId, {
            chapterId: chapter.id,
            expectedRevision,
            documentJson,
          });

          revisionOverrideRef.current.set(tripId, updated.revision);

          queryClient.setQueryData<JournalResponseDto>(
            JOURNAL_QUERY_KEY,
            (current) => {
              if (!current) return current;
              let changed = false;
              const nextTrips = current.trips.map((tr) => {
                if (tr.tripId !== tripId) return tr;
                changed = true;
                return { ...tr, activeChapter: updated };
              });
              return changed ? { ...current, trips: nextTrips } : current;
            }
          );

          if (localVersionRef.current.get(tripId) !== version) {
            return;
          }

          if (unmountedRef.current) return;

          setConflictByTrip((prev) => {
            if (!prev.has(tripId)) return prev;
            const next = new Map(prev);
            next.delete(tripId);
            return next;
          });

          setTripStatus(tripId, 'saved');
          const badgeTimer = window.setTimeout(() => {
            savedBadgeTimersRef.current.delete(tripId);
            setTripStatus(tripId, 'idle');
          }, SAVED_BADGE_MS);
          savedBadgeTimersRef.current.set(tripId, badgeTimer);
        } catch (err) {
          if (
            err instanceof ApiError &&
            err.status === 409 &&
            err.latestChapter
          ) {
            if (!unmountedRef.current) {
              setConflictByTrip((prev) => {
                const next = new Map(prev);
                next.set(tripId, {
                  latestChapter: err.latestChapter!,
                  message: err.message,
                });
                return next;
              });
              setTripStatus(tripId, 'conflict');
            }
          } else if (localVersionRef.current.get(tripId) === version) {
            dirtyTripsRef.current.add(tripId);
            setTripStatus(tripId, 'error');
            if (!unmountedRef.current) {
              pushToast({
                title: t('atlas.journal.saveChapterError'),
                tone: 'danger',
              });
            }
          }
        } finally {
          inFlightTripIdsRef.current.delete(tripId);
          if (
            localVersionRef.current.get(tripId) !== version &&
            dirtyTripsRef.current.has(tripId) &&
            !debounceTimersRef.current.has(tripId)
          ) {
            persistChapterRef.current(tripId);
          }
        }
      })();
    },
    [
      clearDebounceTimer,
      clearSavedBadgeTimer,
      pushToast,
      queryClient,
      setTripStatus,
      t,
    ]
  );

  const persistChapterRef = useRef(persistChapter);
  persistChapterRef.current = persistChapter;

  const scheduleSave = useCallback(
    (tripId: string, immediate = false) => {
      const nextVersion = (localVersionRef.current.get(tripId) ?? 0) + 1;
      localVersionRef.current.set(tripId, nextVersion);
      dirtyTripsRef.current.add(tripId);

      clearSavedBadgeTimer(tripId);
      clearDebounceTimer(tripId);

      if (immediate) {
        persistChapterRef.current(tripId);
      } else {
        setTripStatus(tripId, 'idle');
        const timer = window.setTimeout(() => {
          debounceTimersRef.current.delete(tripId);
          persistChapterRef.current(tripId);
        }, CHAPTER_DEBOUNCE_MS);
        debounceTimersRef.current.set(tripId, timer);
      }
    },
    [clearDebounceTimer, clearSavedBadgeTimer, setTripStatus]
  );

  const updateDocument = useCallback(
    (
      tripId: string,
      updater: (doc: JournalDocumentV1) => JournalDocumentV1,
      options: UpdateDocumentOptions = {}
    ) => {
      const { recordHistory = true, immediate = false } = options;
      const trip = tripsRef.current.find((tr) => tr.tripId === tripId);
      if (!trip) return;
      if (trip.activeChapter && !trip.activeChapter.canEdit) return;

      const currentHist =
        historyByTripRef.current.get(tripId) ??
        createHistory(resolveBaseDocument(trip));
      const nextDoc = updater(currentHist.present);
      if (nextDoc === currentHist.present) return;

      const nextHist: HistoryState<JournalDocumentV1> = recordHistory
        ? pushHistory(currentHist, nextDoc)
        : { ...currentHist, present: nextDoc };

      const nextMap = new Map(historyByTripRef.current);
      nextMap.set(tripId, nextHist);
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);

      scheduleSave(tripId, immediate);
    },
    [scheduleSave]
  );

  const commitHistorySnapshot = useCallback(
    (tripId: string, beforeDoc: JournalDocumentV1) => {
      const currentHist = historyByTripRef.current.get(tripId);
      if (!currentHist) return;
      if (currentHist.present === beforeDoc) return;

      const rebuilt = pushHistory(
        {
          past: currentHist.past,
          present: beforeDoc,
          future: [],
        },
        currentHist.present
      );

      const nextMap = new Map(historyByTripRef.current);
      nextMap.set(tripId, rebuilt);
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);
    },
    []
  );

  const undo = useCallback(
    (tripId: string) => {
      const currentHist = historyByTripRef.current.get(tripId);
      if (!currentHist || !canUndo(currentHist)) return;

      const nextHist = undoHistory(currentHist);
      const nextMap = new Map(historyByTripRef.current);
      nextMap.set(tripId, nextHist);
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);

      scheduleSave(tripId, false);
    },
    [scheduleSave]
  );

  const redo = useCallback(
    (tripId: string) => {
      const currentHist = historyByTripRef.current.get(tripId);
      if (!currentHist || !canRedo(currentHist)) return;

      const nextHist = redoHistory(currentHist);
      const nextMap = new Map(historyByTripRef.current);
      nextMap.set(tripId, nextHist);
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);

      scheduleSave(tripId, false);
    },
    [scheduleSave]
  );

  const canUndoTrip = useCallback(
    (tripId: string) => {
      const hist = historyByTrip.get(tripId);
      return Boolean(hist && canUndo(hist));
    },
    [historyByTrip]
  );

  const canRedoTrip = useCallback(
    (tripId: string) => {
      const hist = historyByTrip.get(tripId);
      return Boolean(hist && canRedo(hist));
    },
    [historyByTrip]
  );

  const flushChapter = useCallback(
    (tripId: string) => {
      clearDebounceTimer(tripId);
      if (dirtyTripsRef.current.has(tripId)) {
        persistChapter(tripId);
      }
    },
    [clearDebounceTimer, persistChapter]
  );

  const flushAllChapters = useCallback(() => {
    for (const tripId of Array.from(dirtyTripsRef.current)) {
      clearDebounceTimer(tripId);
      persistChapter(tripId);
    }
  }, [clearDebounceTimer, persistChapter]);

  const resolveConflictLoadLatest = useCallback(
    (tripId: string) => {
      const conflict = conflictByTrip.get(tripId);
      if (!conflict) return;
      const latest = conflict.latestChapter;
      revisionOverrideRef.current.set(tripId, latest.revision);
      dirtyTripsRef.current.delete(tripId);
      clearDebounceTimer(tripId);

      queryClient.setQueryData<JournalResponseDto>(
        JOURNAL_QUERY_KEY,
        (current) => {
          if (!current) return current;
          return {
            ...current,
            trips: current.trips.map((tr) =>
              tr.tripId === tripId ? { ...tr, activeChapter: latest } : tr
            ),
          };
        }
      );

      const nextMap = new Map(historyByTripRef.current);
      nextMap.set(tripId, createHistory(parseJournalDocument(latest.documentJson)));
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);

      setConflictByTrip((prev) => {
        const next = new Map(prev);
        next.delete(tripId);
        return next;
      });
      setTripStatus(tripId, 'idle');
    },
    [clearDebounceTimer, conflictByTrip, queryClient, setTripStatus]
  );

  const resolveConflictOverwrite = useCallback(
    (tripId: string) => {
      const conflict = conflictByTrip.get(tripId);
      if (!conflict) return;
      revisionOverrideRef.current.set(tripId, conflict.latestChapter.revision);
      setConflictByTrip((prev) => {
        const next = new Map(prev);
        next.delete(tripId);
        return next;
      });
      scheduleSave(tripId, true);
    },
    [conflictByTrip, scheduleSave]
  );

  const applyChapterState = useCallback(
    (state: JournalChapterStateDto) => {
      const { tripId, sharedJournalEnabled, useSharedJournal, activeChapter } =
        state;
      clearDebounceTimer(tripId);
      dirtyTripsRef.current.delete(tripId);
      revisionOverrideRef.current.set(tripId, activeChapter.revision);

      queryClient.setQueryData<JournalResponseDto>(
        JOURNAL_QUERY_KEY,
        (current) => {
          if (!current) return current;
          return {
            ...current,
            trips: current.trips.map((tr) =>
              tr.tripId === tripId
                ? {
                    ...tr,
                    sharedJournalEnabled,
                    useSharedJournal,
                    activeChapter,
                  }
                : tr
            ),
          };
        }
      );

      const nextMap = new Map(historyByTripRef.current);
      nextMap.delete(tripId);
      historyByTripRef.current = nextMap;
      setHistoryByTrip(nextMap);

      setConflictByTrip((prev) => {
        if (!prev.has(tripId)) return prev;
        const next = new Map(prev);
        next.delete(tripId);
        return next;
      });
      setTripStatus(tripId, 'idle');
    },
    [clearDebounceTimer, queryClient, setTripStatus]
  );

  const updateSettings = useCallback(
    async (tripId: string, sharedJournalEnabled: boolean) => {
      flushChapter(tripId);
      try {
        const state = await api.atlas.updateJournalSettings(tripId, {
          sharedJournalEnabled,
        });
        applyChapterState(state);
        pushToast({
          title: sharedJournalEnabled
            ? t('atlas.journal.sharedEnabledToast')
            : t('atlas.journal.sharedDisabledToast'),
        });
      } catch {
        pushToast({
          title: t('atlas.journal.settingsUpdateError'),
          tone: 'danger',
        });
      }
    },
    [applyChapterState, flushChapter, pushToast, t]
  );

  const updateMembership = useCallback(
    async (tripId: string, useSharedJournal: boolean) => {
      flushChapter(tripId);
      try {
        const state = await api.atlas.updateJournalMembership(tripId, {
          useSharedJournal,
        });
        applyChapterState(state);
        pushToast({
          title: useSharedJournal
            ? t('atlas.journal.joinedSharedToast')
            : t('atlas.journal.switchedPersonalToast'),
        });
      } catch {
        pushToast({
          title: t('atlas.journal.membershipUpdateError'),
          tone: 'danger',
        });
      }
    },
    [applyChapterState, flushChapter, pushToast, t]
  );

  const uploadPhoto = useCallback(
    async (
      tripId: string,
      file: File,
      owner?: PhotoUploadOwner
    ): Promise<AttachmentDto | null> => {
      if (!isImageFile(file)) {
        pushToast({
          title: t('atlas.journal.invalidPhotoError'),
          tone: 'danger',
        });
        return null;
      }

      setUploadingTripId(tripId);
      try {
        const label =
          stripFileExtension(file.name) || t('atlas.journal.photoFallbackLabel');
        const uploaded = await api.attachments.upload(tripId, {
          ownerType: owner?.ownerType ?? 'Trip',
          ownerId: owner?.ownerId ?? tripId,
          kind: 'Image',
          label,
          file,
        });
        await queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
        return uploaded;
      } catch {
        if (!unmountedRef.current) {
          pushToast({
            title: t('atlas.journal.uploadPhotoError'),
            tone: 'danger',
          });
        }
        return null;
      } finally {
        if (!unmountedRef.current) {
          setUploadingTripId((current) => (current === tripId ? null : current));
        }
      }
    },
    [pushToast, queryClient, t]
  );

  const uploadPhotos = useCallback(
    async (
      tripId: string,
      files: File[],
      owner?: PhotoUploadOwner
    ): Promise<AttachmentDto[]> => {
      if (files.length === 0) return [];
      const validFiles = files.filter(isImageFile);
      if (validFiles.length === 0) {
        pushToast({
          title: t('atlas.journal.invalidPhotoError'),
          tone: 'danger',
        });
        return [];
      }

      setUploadingTripId(tripId);
      const uploadedList: AttachmentDto[] = [];
      let uploadFailedAny = false;

      try {
        for (const file of validFiles) {
          const label =
            stripFileExtension(file.name) || t('atlas.journal.photoFallbackLabel');
          try {
            const dto = await api.attachments.upload(tripId, {
              ownerType: owner?.ownerType ?? 'Trip',
              ownerId: owner?.ownerId ?? tripId,
              kind: 'Image',
              label,
              file,
            });
            uploadedList.push(dto);
          } catch {
            uploadFailedAny = true;
          }
        }

        if (uploadedList.length > 0) {
          await queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
        }
        if (uploadFailedAny && !unmountedRef.current) {
          pushToast({
            title: t('atlas.journal.uploadPhotoError'),
            tone: 'danger',
          });
        }
      } finally {
        if (!unmountedRef.current) {
          setUploadingTripId((current) => (current === tripId ? null : current));
        }
      }

      return uploadedList;
    },
    [pushToast, queryClient, t]
  );

  const addQuickElement = useCallback(
    (
      tripId: string,
      pageId: string | null,
      buildElement: (page: JournalDocumentV1['pages'][number]) => JournalElement
    ): JournalElement | null => {
      const trip = tripsRef.current.find((tr) => tr.tripId === tripId);
      if (!trip) return null;
      if (trip.activeChapter && !trip.activeChapter.canEdit) return null;

      let created: JournalElement | null = null;
      updateDocument(
        tripId,
        (doc) => {
          if (doc.pages.length === 0) return doc;
          let targetIdx = pageId
            ? doc.pages.findIndex((p) => p.id === pageId)
            : -1;
          if (targetIdx < 0 && trip.currentDayNumber != null) {
            targetIdx = doc.pages.findIndex(
              (p) => p.dayNumber === trip.currentDayNumber
            );
          }
          if (targetIdx < 0) {
            targetIdx = doc.pages.length - 1;
          }
          const page = doc.pages[targetIdx];
          if (page.elements.length >= MAX_ELEMENTS_PER_PAGE) {
            return doc;
          }
          created = buildElement(page);
          const nextPages = doc.pages.map((p, idx) =>
            idx === targetIdx
              ? { ...p, elements: [...p.elements, created!] }
              : p
          );
          return { ...doc, pages: nextPages };
        },
        { recordHistory: true, immediate: true }
      );
      return created;
    },
    [updateDocument]
  );

  const addQuickNote = useCallback(
    (
      tripId: string,
      pageId: string | null,
      text: string,
      title?: string,
      options?: { x?: number; y?: number; variant?: NoteVariant; stickyColor?: StickyColor }
    ) =>
      addQuickElement(tripId, pageId, (page) =>
        createDefaultElement('note', page, {
          text,
          title,
          x: options?.x,
          y: options?.y,
          variant: options?.variant,
          stickyColor: options?.stickyColor,
        })
      ),
    [addQuickElement]
  );

  const addQuickPhoto = useCallback(
    (
      tripId: string,
      pageId: string | null,
      attachmentId: string,
      caption?: string,
      options?: { x?: number; y?: number }
    ) =>
      addQuickElement(tripId, pageId, (page) =>
        createDefaultElement('photo', page, {
          attachmentId,
          caption,
          frame: 'polaroid',
          x: options?.x,
          y: options?.y,
        })
      ),
    [addQuickElement]
  );

  const scheduleServerCoverSave = useCallback(
    (nextCover: HardcoverDesign) => {
      if (coverSaveTimerRef.current !== null) {
        window.clearTimeout(coverSaveTimerRef.current);
      }
      setIsSavingCover(true);
      const serverPayload = toServerCoverRequest(nextCover);
      coverSaveTimerRef.current = window.setTimeout(async () => {
        coverSaveTimerRef.current = null;
        try {
          const saved = await saveLegacyCover(serverPayload);
          if (!unmountedRef.current) {
            queryClient.setQueryData<LegacyJournalResponse>(
              JOURNAL_QUERY_KEY,
              (cur) => (cur ? { ...cur, cover: saved } : cur)
            );
          }
        } catch {
          if (!unmountedRef.current) {
            pushToast({
              title: t('atlas.journal.saveError'),
              tone: 'danger',
            });
          }
        } finally {
          if (!unmountedRef.current) {
            setIsSavingCover(false);
          }
        }
      }, 360);
    },
    [pushToast, queryClient, t]
  );

  const updateCoverDesign = useCallback(
    (patch: Partial<HardcoverDesign>) => {
      setBookDesign((prev) => {
        const next: BookDesignState = {
          ...prev,
          cover: { ...prev.cover, ...patch },
        };
        persistStoredBookDesign(next, userId);
        scheduleServerCoverSave(next.cover);
        return next;
      });
    },
    [scheduleServerCoverSave, userId]
  );

  const updatePage1Design = useCallback(
    (updater: (prev: Page1AuthorDesign) => Page1AuthorDesign) => {
      setBookDesign((prev) => {
        const nextPage1 = updater(prev.page1);
        if (nextPage1 === prev.page1) return prev;
        const next: BookDesignState = { ...prev, page1: nextPage1 };
        persistStoredBookDesign(next, userId);
        return next;
      });
    },
    [userId]
  );

  const updatePage2Design = useCallback(
    (updater: (prev: Page2IndexDesign) => Page2IndexDesign) => {
      setBookDesign((prev) => {
        const nextPage2 = updater(prev.page2);
        if (nextPage2 === prev.page2) return prev;
        const next: BookDesignState = { ...prev, page2: nextPage2 };
        persistStoredBookDesign(next, userId);
        return next;
      });
    },
    [userId]
  );

  useEffect(() => {
    unmountedRef.current = false;
    const onBeforeUnload = () => {
      for (const tripId of Array.from(dirtyTripsRef.current)) {
        persistChapterRef.current(tripId);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      unmountedRef.current = true;

      if (coverSaveTimerRef.current !== null) {
        window.clearTimeout(coverSaveTimerRef.current);
      }
      for (const timer of debounceTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      debounceTimersRef.current.clear();

      for (const timer of savedBadgeTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      savedBadgeTimersRef.current.clear();

      for (const tripId of Array.from(dirtyTripsRef.current)) {
        persistChapterRef.current(tripId);
      }
    };
  }, []);

  const retry = useCallback(() => {
    void journalQuery.refetch();
  }, [journalQuery]);

  return {
    journal: journalQuery.data,
    trips,
    bookDesign,
    isSavingCover,
    updateCoverDesign,
    updatePage1Design,
    updatePage2Design,
    scratchedCount: journalQuery.data?.scratchedCount ?? 0,
    underFoilCount: journalQuery.data?.underFoilCount ?? 0,
    documentOverrides,
    saveStatusByTrip,
    conflictByTrip,
    uploadingTripId,
    isLoading: journalQuery.isLoading,
    isError: journalQuery.isError,
    retry,
    getDocument,
    updateDocument,
    commitHistorySnapshot,
    undo,
    redo,
    canUndoTrip,
    canRedoTrip,
    flushChapter,
    flushAllChapters,
    resolveConflictLoadLatest,
    resolveConflictOverwrite,
    updateSettings,
    updateMembership,
    uploadPhoto,
    uploadPhotos,
    addQuickNote,
    addQuickPhoto,
  };
}
