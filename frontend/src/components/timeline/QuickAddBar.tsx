import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Bed,
  Calendar,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Search,
  TrainFront,
  X,
} from 'lucide-react';
import type {
  CategoryDto,
  CreateStopRequest,
  GeocodingProvider,
  GeocodingResultDto,
} from '@/lib/types';
import { api } from '@/lib/api';
import { getAppLocale } from '@/i18n';
import { usePhoneOffline } from '@/lib/connection';
import { OfflineHint } from '@/components/androidApp/OfflineHint';
import { Button, Chip, Input } from '@/components/ui';

export interface QuickAddBarProps {
  categories: CategoryDto[];
  geocodingProvider?: GeocodingProvider;
  disabled?: boolean;
  insertAtIndex?: number;
  onCancelInsert?: () => void;
  onCreateStop: (body: CreateStopRequest) => Promise<void>;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

type QuickChip = 'place' | 'hotel' | 'transit' | 'event' | 'note';

export function QuickAddBar({
  categories,
  geocodingProvider,
  disabled = false,
  insertAtIndex,
  onCancelInsert,
  onCreateStop,
  inputRef,
}: QuickAddBarProps) {
  const { t } = useTranslation();
  const listboxId = useId();
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchReqIdRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const isSubmitOnlyGeocoder = geocodingProvider === 'nominatim';
  const phoneOffline = usePhoneOffline();

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<QuickChip>('place');
  const [results, setResults] = useState<GeocodingResultDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [submitting, setSubmitting] = useState(false);
  const needsInternet = phoneOffline && !searching && hasSearched && results.length === 0;

  useEffect(() => {
    if (insertAtIndex != null) {
      localInputRef.current?.focus();
    }
  }, [insertAtIndex]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [dropdownOpen]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const executeSearch = async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2 || chip === 'note') return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const reqId = ++searchReqIdRef.current;
    setSearching(true);
    setSearchError(false);
    setDropdownOpen(true);
    try {
      const res = await api.geocoding.search(trimmed, getAppLocale(), controller.signal);
      if (reqId !== searchReqIdRef.current || controller.signal.aborted) return;
      setResults(res.slice(0, 5));
      setHasSearched(true);
      setLastSearchedQuery(trimmed);
      setSearchError(false);
      setActiveIndex(-1);
    } catch {
      if (reqId !== searchReqIdRef.current || controller.signal.aborted) return;
      setResults([]);
      setHasSearched(true);
      setLastSearchedQuery(trimmed);
      setSearchError(true);
      setActiveIndex(-1);
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSearching(false);
      }
    }
  };

  // Nominatim is submit-only per the OSM usage policy, so no debounced search for it.
  useEffect(() => {
    const q = query.trim();
    const minLen = isSubmitOnlyGeocoder ? 2 : 3;
    if (q.length < minLen || chip === 'note') {
      searchAbortRef.current?.abort();
      setResults([]);
      setSearching(false);
      setSearchError(false);
      setHasSearched(false);
      setLastSearchedQuery('');
      setActiveIndex(-1);
      return;
    }

    if (isSubmitOnlyGeocoder) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setSearching(true);
    setSearchError(false);
    setDropdownOpen(true);

    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      searchAbortRef.current = controller;
      try {
        const res = await api.geocoding.search(q, getAppLocale(), controller.signal);
        if (cancelled || controller.signal.aborted) return;
        setResults(res.slice(0, 5));
        setHasSearched(true);
        setSearchError(false);
        setActiveIndex(-1);
      } catch {
        if (cancelled || controller.signal.aborted) return;
        setResults([]);
        setHasSearched(true);
        setSearchError(true);
        setActiveIndex(-1);
      } finally {
        if (!cancelled && !controller.signal.aborted) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, chip, isSubmitOnlyGeocoder]);

  const resolveCategoryId = (selectedChip: QuickChip): string | null => {
    const keyMap: Record<QuickChip, string> = {
      place: 'cat.sightseeing',
      hotel: 'cat.hotel',
      transit: 'cat.transit',
      event: 'cat.event',
      note: 'cat.note',
    };
    const target = keyMap[selectedChip];
    return categories.find((c) => c.translationKey === target)?.id ?? null;
  };

  const submitCustomStop = async () => {
    const trimmed = query.trim();
    if (!trimmed || disabled || submitting) return;
    setSubmitting(true);
    try {
      await onCreateStop({
        title: trimmed,
        categoryId: resolveCategoryId(chip),
        insertAtIndex,
      });
      setQuery('');
      setResults([]);
      setHasSearched(false);
      setSearchError(false);
      setDropdownOpen(false);
      setActiveIndex(-1);
      onCancelInsert?.();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (
      isSubmitOnlyGeocoder &&
      chip !== 'note' &&
      trimmed.length >= 2 &&
      lastSearchedQuery !== trimmed
    ) {
      await executeSearch(trimmed);
      return;
    }
    await submitCustomStop();
  };

  const handlePickGeo = async (item: GeocodingResultDto) => {
    if (disabled || submitting) return;
    setSubmitting(true);
    try {
      await onCreateStop({
        title: item.name || item.displayName.split(',')[0],
        categoryId: resolveCategoryId(chip),
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address || item.displayName,
        insertAtIndex,
      });
      setQuery('');
      setResults([]);
      setHasSearched(false);
      setSearchError(false);
      setDropdownOpen(false);
      setActiveIndex(-1);
      onCancelInsert?.();
    } finally {
      setSubmitting(false);
    }
  };

  const trimmedQuery = query.trim();
  const minQueryLen = isSubmitOnlyGeocoder ? 2 : 3;
  const showDropdown =
    dropdownOpen &&
    chip !== 'note' &&
    trimmedQuery.length >= minQueryLen &&
    (searching || searchError || hasSearched || results.length > 0);

  const customOptionIndex = results.length;
  const totalOptions = results.length + (trimmedQuery ? 1 : 0);

  const activeDescendantId =
    showDropdown && activeIndex >= 0 && activeIndex < totalOptions
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (showDropdown) {
        e.preventDefault();
        setDropdownOpen(false);
        setActiveIndex(-1);
      } else if (insertAtIndex != null) {
        e.preventDefault();
        onCancelInsert?.();
      }
      return;
    }

    if (!showDropdown || totalOptions === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      if (activeIndex < results.length) {
        void handlePickGeo(results[activeIndex]);
      } else if (activeIndex === customOptionIndex) {
        void submitCustomStop();
      }
    }
  };

  const chips: { id: QuickChip; label: string; icon: React.ReactNode }[] = [
    { id: 'place', label: t('timeline.chipPlace'), icon: <MapPin className="h-3 w-3 shrink-0" /> },
    { id: 'hotel', label: t('timeline.chipHotel'), icon: <Bed className="h-3 w-3 shrink-0" /> },
    { id: 'transit', label: t('timeline.chipTransit'), icon: <TrainFront className="h-3 w-3 shrink-0" /> },
    { id: 'event', label: t('timeline.chipEvent'), icon: <Calendar className="h-3 w-3 shrink-0" /> },
    { id: 'note', label: t('timeline.chipNote'), icon: <FileText className="h-3 w-3 shrink-0" /> },
  ];

  const assignInputRef = (el: HTMLInputElement | null) => {
    localInputRef.current = el;
    if (inputRef) {
      inputRef.current = el;
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative px-3 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface)] shrink-0"
    >
      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t('app.search')}
          className="absolute bottom-full start-3 end-3 mb-1.5 atlas-popover p-1 max-h-64 overflow-y-auto atlas-scroll z-30"
        >
          {searching && (
            <div className="px-2.5 py-2.5 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>{t('timeline.searching')}</span>
            </div>
          )}

          {needsInternet && (
            <OfflineHint title={t('androidApp.offline.search')} text={t('androidApp.offline.searchHint')} />
          )}

          {!searching && searchError && !needsInternet && (
            <div className="px-2.5 py-2.5 flex items-center gap-2 text-xs text-[var(--danger-ink)]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{t('app.loadFailed')}</span>
            </div>
          )}

          {!searching && !searchError && !needsInternet && hasSearched && results.length === 0 && (
            <div className="px-2.5 py-2 text-xs text-[var(--ink-muted)]">
              {t('app.noResults')}
            </div>
          )}

          {!searching &&
            results.map((item, idx) => {
              const isActive = activeIndex === idx;
              return (
                <button
                  key={`${item.latitude}-${item.longitude}-${idx}`}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isActive}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => void handlePickGeo(item)}
                  className={`w-full text-start px-2.5 py-2 min-h-11 sm:min-h-9 coarse:min-h-11 rounded-[var(--radius-control)] cursor-pointer transition-colors ${
                    isActive ? 'bg-[var(--surface-hover)]' : 'atlas-interactive'
                  }`}
                >
                  <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                    {item.name || item.displayName.split(',')[0]}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] truncate">
                    {item.address || item.displayName}
                  </div>
                </button>
              );
            })}

          {trimmedQuery && (
            <button
              id={`${listboxId}-opt-${customOptionIndex}`}
              role="option"
              aria-selected={activeIndex === customOptionIndex}
              type="button"
              onMouseEnter={() => setActiveIndex(customOptionIndex)}
              onClick={() => void submitCustomStop()}
              className={`w-full text-start px-2.5 py-2 min-h-11 sm:min-h-9 coarse:min-h-11 rounded-[var(--radius-control)] flex items-center gap-2 text-[13px] font-medium text-[var(--route-ink)] cursor-pointer transition-colors ${
                results.length > 0 || searching || searchError || hasSearched
                  ? 'border-t border-[var(--border-subtle)] mt-1 pt-2'
                  : ''
              } ${activeIndex === customOptionIndex ? 'bg-[var(--surface-hover)]' : 'atlas-interactive'}`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {t('app.add')}: “{trimmedQuery}”
              </span>
            </button>
          )}
        </div>
      )}

      {insertAtIndex != null && (
        <div className="mb-2.5 px-3 py-2 rounded-[var(--radius-control)] border border-dashed border-[var(--route-primary)] bg-[var(--route-primary-soft)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--route-ink)]">
          <span className="truncate">{t('timeline.insertStopHere')}</span>
          <button
            type="button"
            onClick={onCancelInsert}
            aria-label={t('app.cancel')}
            className="relative inline-flex items-center gap-1 min-h-8 coarse:min-h-11 px-2 coarse:px-3 py-1 rounded-[var(--radius-control)] hover:bg-[var(--surface)]/60 cursor-pointer shrink-0 coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-1 coarse:after:inset-x-0"
          >
            <X className="h-3.5 w-3.5" />
            <span>{t('app.cancel')}</span>
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Input
          ref={assignInputRef}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (trimmedQuery.length >= 3 && chip !== 'note') {
              setDropdownOpen(true);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            if (isSubmitOnlyGeocoder && next.trim() !== lastSearchedQuery) {
              setResults([]);
              setHasSearched(false);
              setSearchError(false);
              setActiveIndex(-1);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('timeline.quickAddPlaceholder')}
          className="flex-1 min-w-0"
        />
        {isSubmitOnlyGeocoder && chip !== 'note' && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            loading={searching}
            disabled={disabled || trimmedQuery.length < 2}
            aria-label={t('app.search')}
            title={t('app.search')}
            className="shrink-0"
            onClick={() => void executeSearch(query)}
          >
            {!searching && <Search className="h-4 w-4" />}
          </Button>
        )}
        <Button
          type="submit"
          size="icon"
          variant="primary"
          loading={submitting}
          disabled={disabled || !trimmedQuery}
          aria-label={t('app.add')}
          className="shrink-0"
          onClick={
            isSubmitOnlyGeocoder
              ? (e) => {
                  e.preventDefault();
                  void submitCustomStop();
                }
              : undefined
          }
        >
          {!submitting && <Plus className="h-4 w-4" />}
        </Button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        {chips.map((c) => (
          <Chip
            key={c.id}
            size="sm"
            disabled={disabled}
            selected={chip === c.id}
            onClick={() => setChip(c.id)}
          >
            {c.icon}
            <span>{c.label}</span>
          </Chip>
        ))}
      </div>
    </div>
  );
}
