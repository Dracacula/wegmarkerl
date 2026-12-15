import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDateRange, getAppLocale } from '@/i18n';
import { ApiError, api } from '@/lib/api';
import { errorMessage } from '@/lib/formatters';
import type {
  FillCategoryDto,
  PackingListDto,
  PackingSourceDto,
  PackingSourcesDto,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  Button,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
  Input,
  Skeleton,
  useToast,
} from '@/components/ui';
import { cleanPackingName, normalizePackingName } from './packingModel';
import { usePackingFill, type FillCategoryPayload } from './usePackingList';

const MAX_FILL_SOURCES = 10;
const SAVED_DELETE_UNDO_MS = 6000;

export interface FillDialogProps {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: PackingListDto;
}

interface ReplaceConflict {
  name: string;
  existingId: string;
}

interface PendingSavedDelete {
  id: string;
  title: string;
}

export function FillDialog({ tripId, open, onOpenChange, list }: FillDialogProps) {
  const { t } = useTranslation();
  const locale = getAppLocale();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const fill = usePackingFill(tripId);
  const saveInputId = useId();
  const saveInputRef = useRef<HTMLInputElement>(null);
  const dialogContentRef = useRef<HTMLDivElement>(null);
  const pendingFocusSaveInputRef = useRef(false);

  const [selectedSavedIds, setSelectedSavedIds] = useState<string[]>([]);
  const [selectedTripIds, setSelectedTripIds] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [saveName, setSaveName] = useState('');
  const [savingList, setSavingList] = useState(false);
  const [replaceConflict, setReplaceConflict] = useState<ReplaceConflict | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingSavedDelete | null>(null);
  const [committingDeleteIds, setCommittingDeleteIds] = useState<string[]>([]);
  const [submittingFill, setSubmittingFill] = useState(false);

  const pendingDeleteRef = useRef<PendingSavedDelete | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  const sourcesQueryKey = useMemo(() => ['packing-sources', tripId] as const, [tripId]);
  const sourcesQueryKeyRef = useRef(sourcesQueryKey);
  sourcesQueryKeyRef.current = sourcesQueryKey;

  const commitDeleteSavedList = useCallback(
    async (target: PendingSavedDelete) => {
      setCommittingDeleteIds((prev) =>
        prev.includes(target.id) ? prev : [...prev, target.id]
      );
      try {
        await api.packing.deleteSavedList(target.id);
        await queryClient.invalidateQueries({ queryKey: sourcesQueryKeyRef.current });
      } catch (err) {
        pushToast({ title: errorMessage(err), tone: 'danger' });
      } finally {
        setCommittingDeleteIds((prev) => prev.filter((id) => id !== target.id));
      }
    },
    [pushToast, queryClient]
  );

  const flushPendingDelete = useCallback(() => {
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    const target = pendingDeleteRef.current;
    if (!target) return null;
    pendingDeleteRef.current = null;
    setPendingDelete(null);
    return commitDeleteSavedList(target);
  }, [commitDeleteSavedList]);

  // Flush any pending saved-list delete on unmount
  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      const target = pendingDeleteRef.current;
      if (target) {
        pendingDeleteRef.current = null;
        void api.packing
          .deleteSavedList(target.id)
          .then(() =>
            queryClient.invalidateQueries({ queryKey: sourcesQueryKeyRef.current })
          )
          .catch(() => {});
      }
    };
  }, [queryClient]);

  // Flush pending delete and reset ephemeral dialog state whenever the dialog closes
  useEffect(() => {
    if (!open) {
      void flushPendingDelete();
      setSelectedSavedIds([]);
      setSelectedTripIds([]);
      setOverrides({});
      setSaveName('');
      setSavingList(false);
      setReplaceConflict(null);
      setSubmittingFill(false);
      pendingFocusSaveInputRef.current = false;
    }
  }, [open, flushPendingDelete]);

  // Restore focus to the save input (or dialog container) once saving finishes so Escape always works
  useEffect(() => {
    if (!savingList && pendingFocusSaveInputRef.current) {
      pendingFocusSaveInputRef.current = false;
      if (saveInputRef.current && !saveInputRef.current.disabled) {
        saveInputRef.current.focus();
      } else {
        dialogContentRef.current?.focus();
      }
    }
  }, [savingList]);

  const sourcesQuery = useQuery<PackingSourcesDto>({
    queryKey: sourcesQueryKey,
    queryFn: () => api.packing.sources(tripId),
    enabled: open && Boolean(tripId),
  });

  const sortedSavedIds = useMemo(() => [...selectedSavedIds].sort(), [selectedSavedIds]);
  const sortedTripIds = useMemo(() => [...selectedTripIds].sort(), [selectedTripIds]);
  const sortedIds = useMemo(
    () => [...sortedSavedIds, ...sortedTripIds].sort(),
    [sortedSavedIds, sortedTripIds]
  );

  const selectedSourceCount = sortedSavedIds.length + sortedTripIds.length;
  const hasSelection = selectedSourceCount > 0;
  const atSourceLimit = selectedSourceCount >= MAX_FILL_SOURCES;

  const previewQuery = useQuery<FillCategoryDto[]>({
    queryKey: ['packing-preview', tripId, sortedIds],
    queryFn: () =>
      api.packing.preview(tripId, {
        savedListIds: sortedSavedIds,
        sourceTripIds: sortedTripIds,
      }),
    enabled: open && Boolean(tripId) && hasSelection,
  });

  const previewCategories = useMemo(
    () => (hasSelection ? (previewQuery.data ?? []) : []),
    [hasSelection, previewQuery.data]
  );

  const isItemTicked = (name: string, state: 'New' | 'OnList' | 'Dismissed'): boolean => {
    if (state === 'OnList') return false;
    const key = normalizePackingName(name);
    if (key in overrides) return overrides[key];
    return state === 'New';
  };

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const cat of previewCategories) {
      for (const item of cat.items) {
        if (isItemTicked(item.name, item.state)) {
          count += 1;
        }
      }
    }
    return count;
  }, [previewCategories, overrides]);

  const hasAnySelectableItem = useMemo(
    () =>
      previewCategories.some((cat) =>
        cat.items.some((item) => item.state !== 'OnList')
      ),
    [previewCategories]
  );

  const canSaveCurrent = list.totalCount > 0;

  const toggleSavedSource = (id: string) => {
    setSelectedSavedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (selectedSourceCount >= MAX_FILL_SOURCES) return prev;
      return [...prev, id];
    });
  };

  const toggleTripSource = (id: string) => {
    setSelectedTripIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (selectedSourceCount >= MAX_FILL_SOURCES) return prev;
      return [...prev, id];
    });
  };

  const togglePreviewItem = (name: string, checked: boolean) => {
    const key = normalizePackingName(name);
    setOverrides((prev) => ({ ...prev, [key]: checked }));
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanPackingName(saveName);
    if (!cleaned || !canSaveCurrent || savingList) return;

    setSavingList(true);
    setReplaceConflict(null);
    try {
      await flushPendingDelete();
      const saved = await api.packing.saveAs(tripId, { name: cleaned });
      setSaveName('');
      pendingFocusSaveInputRef.current = true;
      pushToast({
        title: t('packing.saved', { name: saved.name, count: saved.itemCount }),
      });
      await queryClient.invalidateQueries({ queryKey: sourcesQueryKey });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const targetNorm = normalizePackingName(cleaned);
        let existingId =
          sourcesQuery.data?.savedLists.find(
            (s) => normalizePackingName(s.title) === targetNorm
          )?.id ?? '';

        if (!existingId) {
          try {
            const allSaved = await api.packing.savedLists();
            existingId =
              allSaved.find((s) => normalizePackingName(s.name) === targetNorm)?.id ?? '';
          } catch {
            // Fall through if lookup fails
          }
        }

        if (existingId) {
          setReplaceConflict({ name: cleaned, existingId });
        } else {
          pushToast({ title: errorMessage(err), tone: 'danger' });
        }
      } else {
        pushToast({ title: errorMessage(err), tone: 'danger' });
      }
    } finally {
      setSavingList(false);
    }
  };

  const handleConfirmReplace = async () => {
    if (!replaceConflict || savingList) return;
    setSavingList(true);
    try {
      await flushPendingDelete();
      const saved = await api.packing.saveAs(tripId, {
        name: replaceConflict.name,
        replaceSavedListId: replaceConflict.existingId,
      });
      setReplaceConflict(null);
      setSaveName('');
      pendingFocusSaveInputRef.current = true;
      pushToast({
        title: t('packing.saved', { name: saved.name, count: saved.itemCount }),
      });
      await queryClient.invalidateQueries({ queryKey: sourcesQueryKey });
    } catch (err) {
      pushToast({ title: errorMessage(err), tone: 'danger' });
    } finally {
      setSavingList(false);
    }
  };

  const handleDeleteSavedList = (source: PackingSourceDto) => {
    if (pendingDeleteRef.current && pendingDeleteRef.current.id !== source.id) {
      void flushPendingDelete();
    }
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    const next: PendingSavedDelete = { id: source.id, title: source.title };
    pendingDeleteRef.current = next;
    setPendingDelete(next);
    setSelectedSavedIds((prev) => prev.filter((id) => id !== source.id));
    deleteTimerRef.current = window.setTimeout(() => {
      deleteTimerRef.current = null;
      const current = pendingDeleteRef.current;
      if (current?.id === next.id) {
        pendingDeleteRef.current = null;
        setPendingDelete(null);
        void commitDeleteSavedList(current);
      }
    }, SAVED_DELETE_UNDO_MS);
  };

  const handleUndoDeleteSaved = () => {
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    pendingDeleteRef.current = null;
    setPendingDelete(null);
  };

  const handleAddSelected = async () => {
    if (selectedCount === 0 || submittingFill) return;
    const payload: FillCategoryPayload[] = [];
    for (const cat of previewCategories) {
      const tickedItems = cat.items
        .filter((item) => isItemTicked(item.name, item.state))
        .map((item) => ({
          id: crypto.randomUUID(),
          name: item.name,
        }));
      if (tickedItems.length > 0) {
        payload.push({
          id: crypto.randomUUID(),
          name: cat.name,
          items: tickedItems,
        });
      }
    }
    if (payload.length === 0) return;

    setSubmittingFill(true);
    try {
      await fill(payload, selectedSourceCount);
      onOpenChange(false);
    } catch {
      // Error toast is already displayed by usePackingFill
    } finally {
      setSubmittingFill(false);
    }
  };

  const savedLists = useMemo(() => {
    const raw = sourcesQuery.data?.savedLists ?? [];
    const hiddenId = pendingDelete?.id;
    if (!hiddenId && committingDeleteIds.length === 0) return raw;
    return raw.filter(
      (s) => s.id !== hiddenId && !committingDeleteIds.includes(s.id)
    );
  }, [sourcesQuery.data?.savedLists, pendingDelete?.id, committingDeleteIds]);
  const earlierTrips = sourcesQuery.data?.trips ?? [];

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogContentRef}
        tabIndex={-1}
        widthClass="sm:max-w-[880px]"
        sheetOnMobile
        className="h-[min(86dvh,680px)]"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.defaultPrevented) {
            e.preventDefault();
            onOpenChange(false);
          }
        }}
      >
        <DialogHeader>
          <div className="min-w-0">
            <DialogTitle>{t('packing.fillTitle')}</DialogTitle>
            <DialogDescription>{t('packing.fillIntro')}</DialogDescription>
          </div>
          <DialogCloseButton aria-label={t('app.close')} />
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[minmax(260px,312px)_minmax(0,1fr)] overflow-y-auto md:overflow-hidden overscroll-contain">
          {/* Left rail: Saved lists, Save-as form, Earlier trips */}
          <aside className="md:overflow-y-auto md:overscroll-contain atlas-scroll bg-[var(--canvas)]/60 border-b md:border-b-0 md:border-e border-[var(--border-subtle)] px-4 sm:px-5 py-4 space-y-6 min-w-0 shrink-0 md:shrink">
            {sourcesQuery.isError && (
              <div
                role="alert"
                className="rounded-[var(--radius-control)] bg-[var(--danger-soft)] px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-[var(--danger-ink)]"
              >
                <span className="min-w-0">{errorMessage(sourcesQuery.error)}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void sourcesQuery.refetch()}
                >
                  {t('app.retry')}
                </Button>
              </div>
            )}

            {/* Saved lists section */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  {t('packing.savedLists')}
                </h3>
                {savedLists.length > 0 && (
                  <span className="font-numeric text-xs text-[var(--ink-muted)]">
                    {savedLists.length}
                  </span>
                )}
              </div>

              {sourcesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full rounded-[var(--radius-control)]" />
                  <Skeleton className="h-10 w-full rounded-[var(--radius-control)]" />
                </div>
              ) : savedLists.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-1">
                  {t('packing.noSavedLists')}
                </p>
              ) : (
                <ul className="space-y-1">
                  {savedLists.map((source) => {
                    const checked = selectedSavedIds.includes(source.id);
                    const disabled = !checked && atSourceLimit;
                    return (
                      <li
                        key={source.id}
                        className={cn(
                          'flex items-center gap-1.5 rounded-[var(--radius-control)] transition-colors',
                          checked
                            ? 'bg-[var(--route-primary-soft)]'
                            : 'hover:bg-[var(--surface-hover)]'
                        )}
                      >
                        <label
                          className={cn(
                            'flex-1 min-w-0 flex items-center gap-2.5 min-h-10 px-2.5 py-1.5 cursor-pointer select-none',
                            disabled && 'opacity-50 cursor-not-allowed'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleSavedSource(source.id)}
                            className="h-[18px] w-[18px] rounded-[4px] accent-[var(--route-primary)] shrink-0 cursor-pointer"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-[var(--ink-primary)] truncate">
                              {source.title}
                            </span>
                            <span className="block font-numeric text-xs text-[var(--ink-muted)]">
                              {t('packing.things', { count: source.itemCount })}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-label={t('packing.deleteSavedList', { name: source.title })}
                          onClick={() => handleDeleteSavedList(source)}
                          className="h-9 w-9 me-1 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] hover:text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {pendingDelete && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]"
                >
                  <span className="min-w-0 truncate">
                    {t('packing.savedDeleted', { name: pendingDelete.title })}
                  </span>
                  <button
                    type="button"
                    onClick={handleUndoDeleteSaved}
                    className="font-semibold text-[var(--route-ink)] underline underline-offset-2 cursor-pointer shrink-0 hover:text-[var(--route-primary-hover)]"
                  >
                    {t('app.undo')}
                  </button>
                </div>
              )}

              {/* Save this list as form */}
              <form
                onSubmit={(e) => void handleSaveSubmit(e)}
                className="pt-2 border-t border-[var(--border-subtle)] space-y-2"
              >
                <label
                  htmlFor={saveInputId}
                  className="block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  {t('packing.saveAs')}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    ref={saveInputRef}
                    id={saveInputId}
                    type="text"
                    inputSize="sm"
                    maxLength={80}
                    value={saveName}
                    disabled={!canSaveCurrent || savingList}
                    placeholder={t('packing.saveAsPlaceholder')}
                    onChange={(e) => {
                      setSaveName(e.target.value);
                      if (replaceConflict) setReplaceConflict(null);
                    }}
                    className="flex-1 min-w-0"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    disabled={!canSaveCurrent || savingList || !cleanPackingName(saveName)}
                  >
                    {t('app.save')}
                  </Button>
                </div>

                {replaceConflict && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--walk-accent-soft)] text-xs text-[var(--walk-ink)]"
                  >
                    <span className="font-medium min-w-0">
                      {t('packing.replace', { name: replaceConflict.name })}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={savingList}
                        onClick={() => setReplaceConflict(null)}
                      >
                        {t('app.cancel')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={savingList}
                        onClick={() => void handleConfirmReplace()}
                      >
                        {t('packing.replaceAction')}
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            </section>

            {/* Earlier trips section */}
            <section className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-2 pt-3">
                <h3 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  {t('packing.earlierTrips')}
                </h3>
                {earlierTrips.length > 0 && (
                  <span className="font-numeric text-xs text-[var(--ink-muted)]">
                    {earlierTrips.length}
                  </span>
                )}
              </div>

              {sourcesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
                  <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
                </div>
              ) : earlierTrips.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-1">
                  {t('packing.noEarlierTrips')}
                </p>
              ) : (
                <ul className="space-y-1">
                  {earlierTrips.map((trip) => {
                    const checked = selectedTripIds.includes(trip.id);
                    const disabled = !checked && atSourceLimit;
                    const dateRange = formatDateRange(trip.startDate, trip.endDate, locale);
                    return (
                      <li
                        key={trip.id}
                        className={cn(
                          'rounded-[var(--radius-control)] transition-colors',
                          checked
                            ? 'bg-[var(--route-primary-soft)]'
                            : 'hover:bg-[var(--surface-hover)]'
                        )}
                      >
                        <label
                          className={cn(
                            'flex items-start gap-2.5 min-h-11 px-2.5 py-2 cursor-pointer select-none',
                            disabled && 'opacity-50 cursor-not-allowed'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleTripSource(trip.id)}
                            className="mt-0.5 h-[18px] w-[18px] rounded-[4px] accent-[var(--route-primary)] shrink-0 cursor-pointer"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-[var(--ink-primary)] truncate">
                              {trip.title}
                            </span>
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 font-numeric text-xs text-[var(--ink-muted)]">
                              {dateRange && <span>{dateRange}</span>}
                              <span>{t('packing.things', { count: trip.itemCount })}</span>
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </aside>

          {/* Right pane: Merged preview */}
          <section className="md:overflow-y-auto md:overscroll-contain atlas-scroll px-4 sm:px-6 py-4 min-w-0 flex-1 flex flex-col">
            {!hasSelection ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 max-w-sm mx-auto">
                <div className="h-11 w-11 rounded-full bg-[var(--surface-inset)] flex items-center justify-center text-[var(--ink-muted)] mb-3">
                  <Layers className="h-5 w-5" />
                </div>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {t('packing.pickSource')}
                </p>
              </div>
            ) : previewQuery.isLoading ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-9 w-full rounded-[var(--radius-control)]" />
                  <Skeleton className="h-9 w-full rounded-[var(--radius-control)]" />
                  <Skeleton className="h-9 w-4/5 rounded-[var(--radius-control)]" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-full rounded-[var(--radius-control)]" />
                  <Skeleton className="h-9 w-5/6 rounded-[var(--radius-control)]" />
                </div>
              </div>
            ) : previewQuery.isError ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-3">
                <p className="text-sm text-[var(--danger-ink)]">
                  {errorMessage(previewQuery.error)}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void previewQuery.refetch()}
                >
                  {t('app.retry')}
                </Button>
              </div>
            ) : previewCategories.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-center py-10 px-4">
                <p className="text-sm text-[var(--ink-muted)]">
                  {t('packing.nothingToAdd')}
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {t('packing.preview')}
                  </h3>
                  <span className="font-numeric text-xs text-[var(--ink-muted)]">
                    {t('packing.selectedCount', { count: selectedCount })}
                  </span>
                </div>

                {!hasAnySelectableItem && (
                  <p className="text-xs text-[var(--ink-muted)] bg-[var(--surface-inset)] rounded-[var(--radius-control)] px-3 py-2">
                    {t('packing.nothingToAdd')}
                  </p>
                )}

                {previewCategories.map((category) => (
                  <div key={category.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                      <h4 className="text-xs font-semibold text-[var(--ink-secondary)] truncate">
                        {category.name}
                      </h4>
                      <span className="font-numeric text-xs text-[var(--ink-faint)] shrink-0">
                        {category.items.length}
                      </span>
                    </div>

                    <ul className="space-y-0.5">
                      {category.items.map((item) => {
                        const isOnList = item.state === 'OnList';
                        const isDismissed = item.state === 'Dismissed';
                        const checked = isItemTicked(item.name, item.state);

                        return (
                          <li key={item.name}>
                            <label
                              className={cn(
                                'flex items-center gap-2.5 min-h-10 px-2 py-1.5 rounded-[var(--radius-control)] select-none transition-colors',
                                isOnList
                                  ? 'opacity-65 cursor-not-allowed'
                                  : 'cursor-pointer hover:bg-[var(--surface-hover)]'
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isOnList}
                                onChange={(e) =>
                                  togglePreviewItem(item.name, e.target.checked)
                                }
                                className="h-[18px] w-[18px] rounded-[4px] accent-[var(--route-primary)] shrink-0 cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span
                                  className={cn(
                                    'text-sm leading-snug',
                                    isOnList
                                      ? 'text-[var(--ink-muted)]'
                                      : checked
                                        ? 'font-medium text-[var(--ink-primary)]'
                                        : 'text-[var(--ink-secondary)]'
                                  )}
                                >
                                  {item.name}
                                </span>
                                {isOnList && (
                                  <span className="text-xs text-[var(--ink-muted)]">
                                    {t('packing.alreadyOnList')}
                                  </span>
                                )}
                                {isDismissed && (
                                  <span className="text-xs text-[var(--walk-ink)]">
                                    {t('packing.youDeleted')}
                                  </span>
                                )}
                              </span>
                              {item.sourceCount > 1 && (
                                <span className="px-1.5 py-0.5 rounded-[var(--radius-inner)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-[11px] font-medium font-numeric shrink-0">
                                  {t('packing.onLists', { count: item.sourceCount })}
                                </span>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            {t('app.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={selectedCount === 0 || submittingFill}
            onClick={() => void handleAddSelected()}
          >
            {t('packing.addThings', { count: selectedCount })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
}
