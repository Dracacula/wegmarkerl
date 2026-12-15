import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/components/ui';
import { api } from '@/lib/api';
import type { JournalResponseDto, JournalTripDto } from '@/lib/types';
import { MAX_JOURNAL_NOTE_LENGTH } from './journalPagination';

export type JournalSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export const JOURNAL_QUERY_KEY = ['atlas', 'journal'] as const;
const NOTE_DEBOUNCE_MS = 700;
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

export interface UseJournalResult {
  journal: JournalResponseDto | undefined;
  trips: readonly JournalTripDto[];
  scratchedCount: number;
  underFoilCount: number;
  draftNotes: ReadonlyMap<string, string>;
  saveStatusByTrip: ReadonlyMap<string, JournalSaveStatus>;
  uploadingTripId: string | null;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  setNoteDraft: (tripId: string, text: string) => void;
  flushNote: (tripId: string) => void;
  flushAllNotes: () => void;
  uploadPhotos: (tripId: string, files: File[]) => Promise<void>;
}

export function useJournal(): UseJournalResult {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const journalQuery = useQuery({
    queryKey: JOURNAL_QUERY_KEY,
    queryFn: () => api.atlas.journal(),
    staleTime: 0,
  });

  const [draftNotes, setDraftNotes] = useState<Map<string, string>>(() => new Map());
  const [saveStatusByTrip, setSaveStatusByTrip] = useState<Map<string, JournalSaveStatus>>(
    () => new Map()
  );
  const [uploadingTripId, setUploadingTripId] = useState<string | null>(null);

  const draftNotesRef = useRef<Map<string, string>>(draftNotes);
  const dirtyTripsRef = useRef<Set<string>>(new Set());
  const inFlightTripIdsRef = useRef<Set<string>>(new Set());
  const noteVersionRef = useRef<Map<string, number>>(new Map());
  const debounceTimersRef = useRef<Map<string, number>>(new Map());
  const savedBadgeTimersRef = useRef<Map<string, number>>(new Map());
  const unmountedRef = useRef(false);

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

  const persistNote = useCallback(
    (tripId: string) => {
      clearDebounceTimer(tripId);
      if (!dirtyTripsRef.current.has(tripId)) return;
      if (inFlightTripIdsRef.current.has(tripId)) return;

      const text = draftNotesRef.current.get(tripId);
      if (text === undefined) {
        dirtyTripsRef.current.delete(tripId);
        return;
      }

      const version = noteVersionRef.current.get(tripId) ?? 0;
      dirtyTripsRef.current.delete(tripId);
      inFlightTripIdsRef.current.add(tripId);
      clearSavedBadgeTimer(tripId);
      setTripStatus(tripId, 'saving');

      void (async () => {
        try {
          await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
          await api.atlas.saveJournalNote(tripId, text);

          if (noteVersionRef.current.get(tripId) !== version) {
            return;
          }

          await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
          queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (current) => {
            if (!current) return current;
            let changed = false;
            const nextTrips = current.trips.map((trip) => {
              if (trip.tripId !== tripId || trip.note === text) return trip;
              changed = true;
              return { ...trip, note: text };
            });
            return changed ? { ...current, trips: nextTrips } : current;
          });

          if (unmountedRef.current) return;

          if (draftNotesRef.current.has(tripId)) {
            const nextDrafts = new Map(draftNotesRef.current);
            nextDrafts.delete(tripId);
            draftNotesRef.current = nextDrafts;
            setDraftNotes(nextDrafts);
          }

          setTripStatus(tripId, 'saved');
          const badgeTimer = window.setTimeout(() => {
            savedBadgeTimersRef.current.delete(tripId);
            setTripStatus(tripId, 'idle');
          }, SAVED_BADGE_MS);
          savedBadgeTimersRef.current.set(tripId, badgeTimer);
        } catch {
          if (noteVersionRef.current.get(tripId) === version) {
            dirtyTripsRef.current.add(tripId);
            setTripStatus(tripId, 'error');
            if (!unmountedRef.current) {
              pushToast({
                title: t('atlas.journal.saveNoteError'),
                tone: 'danger',
              });
            }
          }
        } finally {
          inFlightTripIdsRef.current.delete(tripId);
          if (
            noteVersionRef.current.get(tripId) !== version &&
            dirtyTripsRef.current.has(tripId) &&
            !debounceTimersRef.current.has(tripId)
          ) {
            persistNoteRef.current(tripId);
          }
        }
      })();
    },
    [clearDebounceTimer, clearSavedBadgeTimer, pushToast, queryClient, setTripStatus, t]
  );

  const persistNoteRef = useRef(persistNote);
  persistNoteRef.current = persistNote;

  const setNoteDraft = useCallback(
    (tripId: string, rawText: string) => {
      const text =
        rawText.length > MAX_JOURNAL_NOTE_LENGTH
          ? rawText.slice(0, MAX_JOURNAL_NOTE_LENGTH)
          : rawText;

      const nextVersion = (noteVersionRef.current.get(tripId) ?? 0) + 1;
      noteVersionRef.current.set(tripId, nextVersion);
      dirtyTripsRef.current.add(tripId);

      const nextDrafts = new Map(draftNotesRef.current);
      nextDrafts.set(tripId, text);
      draftNotesRef.current = nextDrafts;
      setDraftNotes(nextDrafts);

      clearSavedBadgeTimer(tripId);
      setTripStatus(tripId, 'idle');
      clearDebounceTimer(tripId);

      const timer = window.setTimeout(() => {
        debounceTimersRef.current.delete(tripId);
        persistNoteRef.current(tripId);
      }, NOTE_DEBOUNCE_MS);
      debounceTimersRef.current.set(tripId, timer);
    },
    [clearDebounceTimer, clearSavedBadgeTimer, setTripStatus]
  );

  const flushNote = useCallback(
    (tripId: string) => {
      clearDebounceTimer(tripId);
      if (dirtyTripsRef.current.has(tripId)) {
        persistNote(tripId);
      }
    },
    [clearDebounceTimer, persistNote]
  );

  const flushAllNotes = useCallback(() => {
    for (const tripId of Array.from(dirtyTripsRef.current)) {
      clearDebounceTimer(tripId);
      persistNote(tripId);
    }
  }, [clearDebounceTimer, persistNote]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;

      for (const timer of debounceTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      debounceTimersRef.current.clear();

      for (const timer of savedBadgeTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      savedBadgeTimersRef.current.clear();

      for (const tripId of Array.from(dirtyTripsRef.current)) {
        persistNoteRef.current(tripId);
      }
    };
  }, []);

  const uploadPhotos = useCallback(
    async (tripId: string, files: File[]) => {
      if (files.length === 0) return;

      const validFiles = files.filter(isImageFile);
      if (validFiles.length === 0) {
        pushToast({
          title: t('atlas.journal.invalidPhotoError'),
          tone: 'danger',
        });
        return;
      }

      const hadInvalid = validFiles.length < files.length;
      if (hadInvalid && !unmountedRef.current) {
        pushToast({
          title: t('atlas.journal.invalidPhotoError'),
          tone: 'danger',
        });
      }

      setUploadingTripId(tripId);
      let uploadedAny = false;
      let uploadFailedAny = false;

      try {
        for (const file of validFiles) {
          const label =
            stripFileExtension(file.name) || t('atlas.journal.photoFallbackLabel');
          try {
            await api.attachments.upload(tripId, {
              ownerType: 'Trip',
              ownerId: tripId,
              kind: 'Image',
              label,
              file,
            });
            uploadedAny = true;
          } catch {
            uploadFailedAny = true;
          }
        }

        if (uploadedAny) {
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
    },
    [pushToast, queryClient, t]
  );

  const retry = useCallback(() => {
    void journalQuery.refetch();
  }, [journalQuery]);

  return {
    journal: journalQuery.data,
    trips: journalQuery.data?.trips ?? EMPTY_TRIPS,
    scratchedCount: journalQuery.data?.scratchedCount ?? 0,
    underFoilCount: journalQuery.data?.underFoilCount ?? 0,
    draftNotes,
    saveStatusByTrip,
    uploadingTripId,
    isLoading: journalQuery.isLoading,
    isError: journalQuery.isError,
    retry,
    setNoteDraft,
    flushNote,
    flushAllNotes,
    uploadPhotos,
  };
}
