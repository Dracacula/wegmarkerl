import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  AlertCircle,
  ArrowLeft,
  CloudOff,
  Layers,
  Luggage,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { errorMessage } from '@/lib/formatters';
import { useCanReachTrips } from '@/lib/connection';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { cn } from '@/lib/utils';
import {
  Button,
  EmptyState,
  Input,
  Skeleton,
  Switch,
  buttonClass,
} from '@/components/ui';
import {
  cleanPackingName,
  hiddenPackedMatches,
  visibleItems,
} from './packingModel';
import {
  allGroupItems,
  combineBagCount,
  combinePackingTotals,
  visibleGroupItems,
} from './groupPackingModel';
import { useGroupPacking } from './useGroupPacking';
import { usePackingList } from './usePackingList';
import { BagBar } from './BagBar';
import { FillDialog } from './FillDialog';
import { GroupPackingCard, GroupPackingErrorCard } from './GroupPackingCard';
import { PackingCard } from './PackingCard';
import { PackingDock } from './PackingDock';
import { PackingPhoneList } from './PackingPhoneList';

const PACKING_DRAG_DISTANCE_PX = 6;

function sharedOpenId(categoryId: string): string {
  return `shared:${categoryId}`;
}

export interface PackingPanelProps {
  tripId: string;
  tripTitle: string;
  memberCount?: number;
  canDeleteAny?: boolean;
}

interface ActiveDragPayload {
  type: 'item' | 'category' | 'groupItem';
  itemId?: string;
  categoryId?: string;
  name: string;
}

function DraftCategoryCard({
  allowShared = false,
  onCommit,
  onCancel,
}: {
  allowShared?: boolean;
  onCommit: (name: string, shared: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    const cleaned = cleanPackingName(name);
    if (cleaned) {
      onCommit(cleaned, allowShared && shared);
    } else {
      onCancel();
    }
  };

  const cancel = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    onCancel();
  };

  const handleContainerBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && containerRef.current?.contains(next)) {
      return;
    }
    commit();
  };

  return (
    <div
      ref={containerRef}
      onBlur={handleContainerBlur}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      }}
      className={cn(
        'px-3 py-2.5 flex items-center gap-2 min-h-12 transition-colors',
        allowShared && shared
          ? 'bg-[var(--packing-group-bg)] border border-[var(--packing-group-border)] rounded-[var(--radius-card)] shadow-[var(--elevation-card)]'
          : 'atlas-card'
      )}
    >
      <input
        ref={inputRef}
        type="text"
        value={name}
        placeholder={t('packing.categoryName')}
        aria-label={t('packing.categoryName')}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        className="flex-1 min-w-0 h-8 px-2 rounded-[var(--radius-inner)] bg-[var(--surface-inset)] border border-[var(--border-input)] text-[15px] font-semibold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
      />
      {allowShared && (
        <button
          type="button"
          data-draft-shared-toggle="true"
          aria-pressed={shared}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (
              e.pointerType === 'mouse' ||
              e.pointerType === 'touch' ||
              e.pointerType === 'pen'
            ) {
              e.preventDefault();
            }
          }}
          onClick={() => setShared((prev) => !prev)}
          className={cn(
            'h-8 px-2.5 rounded-[var(--radius-pill)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer select-none transition-colors',
            shared
              ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1.5px_var(--route-primary)]'
              : 'bg-[var(--surface)] text-[var(--ink-secondary)] shadow-[inset_0_0_0_1px_var(--border-input)] hover:bg-[var(--surface-hover)]'
          )}
        >
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('packing.sharedToggle')}</span>
        </button>
      )}
    </div>
  );
}

export function PackingPanel({
  tripId,
  tripTitle,
  memberCount = 1,
  canDeleteAny = false,
}: PackingPanelProps) {
  const { t } = useTranslation();
  const online = useCanReachTrips();
  const breakpoint = useBreakpoint();
  const readOnly = !online;
  const switchId = useId();

  const {
    list,
    isLoading,
    error,
    refetch,
    run,
    packCategoryWithUndo,
    deleteItemWithUndo,
    deleteCategoryWithUndo,
    deleteBagWithUndo,
  } = usePackingList(tripId);

  const [query, setQuery] = useState('');
  const [showPacked, setShowPacked] = useState(false);
  const [openCategoryId, setOpenCategoryId] = useState<string | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);

  const handleGroupCategoryIdRemapped = useCallback(
    (requestedId: string, canonicalId: string) => {
      setOpenCategoryId((prev) =>
        prev === sharedOpenId(requestedId) ? sharedOpenId(canonicalId) : prev
      );
    },
    []
  );

  const groupPacking = useGroupPacking(tripId, {
    enabled: memberCount > 1,
    canDeleteAny,
    onCategoryIdRemapped: handleGroupCategoryIdRemapped,
  });
  const groupCard = groupPacking.card;
  const showGroupCard = memberCount > 1;
  const activeGroupCard = showGroupCard ? groupCard : undefined;

  useEffect(() => {
    if (readOnly && addingCategory) {
      setAddingCategory(false);
    }
  }, [addingCategory, readOnly]);
  const [selectedBagId, setSelectedBagId] = useState<string>('');
  const [activeDrag, setActiveDrag] = useState<ActiveDragPayload | null>(null);
  const [dockBumpKey, setDockBumpKey] = useState(0);
  const [fillOpen, setFillOpen] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const desktopContainerRef = useRef<HTMLDivElement>(null);
  const pendingCategoryFocusRef = useRef<{
    kind: 'personal' | 'group';
    removedCategoryId: string;
    targetSelector: string | null;
  } | null>(null);

  const announce = useCallback((message: string) => {
    setLiveAnnouncement(message);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: PACKING_DRAG_DISTANCE_PX },
    })
  );

  // Resolve chosen bag id with automatic fallback to the first bag when absent or removed
  const chosenBag = useMemo(() => {
    if (!list || list.bags.length === 0) return undefined;
    return list.bags.find((b) => b.id === selectedBagId) ?? list.bags[0];
  }, [list, selectedBagId]);

  const chosenBagId = chosenBag?.id ?? '';
  const chosenBagName = chosenBag?.name ?? '';

  const bagsById = useMemo(
    () => new Map((list?.bags ?? []).map((b) => [b.id, b.name])),
    [list?.bags]
  );

  const itemsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of list?.categories ?? []) {
      for (const item of cat.items) {
        map.set(item.id, item.name);
      }
    }
    return map;
  }, [list?.categories]);

  const groupItemsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of allGroupItems(activeGroupCard)) {
      map.set(item.id, item.name);
    }
    return map;
  }, [activeGroupCard]);

  const { packedCount: combinedPackedCount, totalCount: combinedTotalCount } = useMemo(
    () => combinePackingTotals(list, activeGroupCard),
    [activeGroupCard, list]
  );

  const getBagCount = useCallback(
    (bagId: string) => combineBagCount(list, activeGroupCard, bagId),
    [activeGroupCard, list]
  );

  const handleDeleteBag = useCallback(
    (bagId: string) => {
      deleteBagWithUndo(
        bagId,
        showGroupCard ? groupPacking.beginBagDelete : undefined
      );
    },
    [deleteBagWithUndo, groupPacking.beginBagDelete, showGroupCard]
  );

  const handleClaimGroupItem = useCallback(
    (id: string) => {
      groupPacking.claimItem(id);
      const itemName = groupItemsById.get(id);
      if (itemName) {
        announce(t('packing.groupAnnouncedClaimed', { name: itemName }));
      }
    },
    [announce, groupItemsById, groupPacking, t]
  );

  const handleHandBackGroupItem = useCallback(
    (id: string) => {
      groupPacking.handBackItem(id);
      const itemName = groupItemsById.get(id);
      if (itemName) {
        announce(t('packing.groupAnnouncedHandedBack', { name: itemName }));
      }
    },
    [announce, groupItemsById, groupPacking, t]
  );

  const handlePackGroupItem = useCallback(
    (id: string) => {
      if (!chosenBagId) return;
      groupPacking.packItem(id, chosenBagId);
      const itemName = groupItemsById.get(id);
      if (itemName && chosenBagName) {
        announce(
          t('packing.announcedPacked', {
            name: itemName,
            bag: chosenBagName,
          })
        );
      }
    },
    [announce, chosenBagId, chosenBagName, groupItemsById, groupPacking, t]
  );

  const handleUnpackGroupItem = useCallback(
    (id: string) => {
      groupPacking.unpackItem(id);
      const itemName = groupItemsById.get(id);
      if (itemName) {
        announce(t('packing.announcedUnpacked', { name: itemName }));
      }
    },
    [announce, groupItemsById, groupPacking, t]
  );

  const handleShareCategory = useCallback(
    (categoryId: string) => {
      void groupPacking.sharePersonalCategory(categoryId).then((res) => {
        if (!res) return;
        const nextOpenId = res.group.categories.some((c) => c.id === categoryId)
          ? sharedOpenId(categoryId)
          : null;
        setOpenCategoryId((prev) => (prev === categoryId ? nextOpenId : prev));
      });
    },
    [groupPacking]
  );

  const handleUnshareCategory = useCallback(
    (categoryId: string) => {
      const currentSharedId = sharedOpenId(categoryId);
      void groupPacking.unshareGroupCategory(categoryId).then((res) => {
        if (!res) return;
        const nextOpenId = res.list.categories.some((c) => c.id === categoryId)
          ? categoryId
          : null;
        setOpenCategoryId((prev) =>
          prev === currentSharedId ? nextOpenId : prev
        );
      });
    },
    [groupPacking]
  );

  const dndAnnouncements = useMemo<Announcements>(() => {
    const resolveDragName = (data: unknown): string => {
      const payload = data as ActiveDragPayload | undefined;
      return payload?.name ?? '';
    };
    const resolveOverBagName = (overId: string | number | undefined): string => {
      if (!overId) return '';
      const idStr = String(overId);
      if (idStr === 'dock') return chosenBagName;
      if (idStr.startsWith('bag:')) {
        return bagsById.get(idStr.slice(4)) ?? chosenBagName;
      }
      return '';
    };

    return {
      onDragStart({ active }) {
        const name = resolveDragName(active.data.current);
        return name ? t('packing.dndPickedUp', { name }) : '';
      },
      onDragOver({ active, over }) {
        const name = resolveDragName(active.data.current);
        const bag = resolveOverBagName(over?.id);
        return name && bag ? t('packing.dndOverBag', { name, bag }) : '';
      },
      onDragEnd({ active, over }) {
        const name = resolveDragName(active.data.current);
        const bag = resolveOverBagName(over?.id);
        if (name && bag) {
          return t('packing.dndDropped', { name, bag });
        }
        return name ? t('packing.dndCancelled', { name }) : '';
      },
      onDragCancel({ active }) {
        const name = resolveDragName(active.data.current);
        return name ? t('packing.dndCancelled', { name }) : '';
      },
    };
  }, [bagsById, chosenBagName, t]);

  const trimmedQuery = query.trim();
  const hiddenMatches = useMemo(
    () => (list ? hiddenPackedMatches(list, query, showPacked) : 0),
    [list, query, showPacked]
  );

  const categoryRows = useMemo(() => {
    if (!list) return [];
    const mapped = list.categories.map((category) => ({
      category,
      visible: visibleItems(category, query, showPacked),
    }));
    if (trimmedQuery) {
      return mapped.filter((entry) => entry.visible.length > 0);
    }
    return mapped;
  }, [list, query, showPacked, trimmedQuery]);

  const groupCategoryRows = useMemo(() => {
    if (!showGroupCard || !activeGroupCard) return [];
    const mapped = activeGroupCard.categories.map((category) => ({
      category,
      visible: visibleGroupItems(category.items, query),
    }));
    if (trimmedQuery) {
      return mapped.filter((entry) => entry.visible.length > 0);
    }
    return mapped;
  }, [activeGroupCard, query, showGroupCard, trimmedQuery]);

  const showGroupError = Boolean(
    showGroupCard && !activeGroupCard && groupPacking.isError && !trimmedQuery
  );

  useEffect(() => {
    const pending = pendingCategoryFocusRef.current;
    if (!pending) return;
    if (
      pending.kind === 'personal' &&
      categoryRows.some((entry) => entry.category.id === pending.removedCategoryId)
    ) {
      return;
    }
    if (
      pending.kind === 'group' &&
      groupCategoryRows.some(
        (entry) => entry.category.id === pending.removedCategoryId
      )
    ) {
      return;
    }
    pendingCategoryFocusRef.current = null;
    const container = desktopContainerRef.current;
    if (!container) return;

    const target =
      (pending.targetSelector
        ? container.querySelector<HTMLElement>(pending.targetSelector)
        : null) ??
      container.querySelector<HTMLElement>('[data-packing-add-category="true"]') ??
      container.querySelector<HTMLElement>('[data-packing-search="true"]');
    target?.focus();
  }, [categoryRows, groupCategoryRows]);

  if (isLoading) {
    return (
      <div className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-28 rounded-full" />
              <Skeleton className="h-9 w-48" />
              <Skeleton className="h-9 w-28" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_224px] lg:grid-cols-[minmax(0,1fr)_236px] gap-6 items-start">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <Skeleton className="h-36 w-full rounded-[var(--radius-card)]" />
              <Skeleton className="h-36 w-full rounded-[var(--radius-card)]" />
              <Skeleton className="h-36 w-full rounded-[var(--radius-card)]" />
            </div>
            <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !list) {
    if (!online) {
      return (
        <div className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)] flex items-center justify-center p-4">
          <EmptyState
            icon={<CloudOff className="h-6 w-6 text-[var(--walk-ink)]" />}
            title={t('packing.offlineEmptyTitle')}
            description={t('packing.offlineEmptyDescription')}
            action={
              <Button variant="primary" onClick={() => void refetch()}>
                {t('app.retry')}
              </Button>
            }
            secondaryAction={
              <Link to="/" className={buttonClass('secondary', 'md')}>
                <ArrowLeft className="h-4 w-4" />
                {t('app.backToTrips')}
              </Link>
            }
          />
        </div>
      );
    }

    return (
      <div className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)] flex items-center justify-center p-4">
        <EmptyState
          icon={<AlertCircle className="h-6 w-6 text-[var(--danger-ink)]" />}
          title={t('packing.loadFailed')}
          description={error ? errorMessage(error) : t('app.errorGeneric')}
          action={
            <Button variant="primary" onClick={() => void refetch()}>
              {t('app.retry')}
            </Button>
          }
          secondaryAction={
            <Link to="/" className={buttonClass('secondary', 'md')}>
              <ArrowLeft className="h-4 w-4" />
              {t('app.backToTrips')}
            </Link>
          }
        />
      </div>
    );
  }

  const liveRegion = (
    <div
      className="sr-only"
      aria-live="polite"
      aria-atomic="true"
      data-packing-live="true"
    >
      {liveAnnouncement}
    </div>
  );

  if (breakpoint === 'phone') {
    return (
      <>
        {liveRegion}
        <PackingPhoneList
          list={list}
          categoryRows={categoryRows}
          query={query}
          onQueryChange={setQuery}
          showPacked={showPacked}
          onShowPackedChange={setShowPacked}
          hiddenMatches={hiddenMatches}
          chosenBagId={chosenBagId}
          chosenBagName={chosenBagName}
          onChooseBag={setSelectedBagId}
          bagsById={bagsById}
          packedCount={combinedPackedCount}
          totalCount={combinedTotalCount}
          getBagCount={getBagCount}
          showGroupCard={showGroupCard}
          groupCard={activeGroupCard}
          groupError={showGroupCard && !activeGroupCard && groupPacking.isError}
          onRetryGroup={() => void groupPacking.refetch()}
          groupCategoryRows={groupCategoryRows}
          onAddGroupCategory={groupPacking.addCategory}
          onRenameGroupCategory={groupPacking.renameCategory}
          onDeleteGroupCategory={groupPacking.deleteCategory}
          onShareCategory={handleShareCategory}
          onUnshareGroupCategory={handleUnshareCategory}
          sharingCategoryIds={groupPacking.sharingCategoryIds}
          onAddGroupItem={groupPacking.addItem}
          onRenameGroupItem={groupPacking.renameItem}
          onClaimGroupItem={handleClaimGroupItem}
          onHandBackGroupItem={handleHandBackGroupItem}
          onPackGroupItem={handlePackGroupItem}
          onUnpackGroupItem={handleUnpackGroupItem}
          onDeleteGroupItem={groupPacking.deleteItem}
          readOnly={readOnly}
          run={run}
          onPackCategory={packCategoryWithUndo}
          onDeleteItem={deleteItemWithUndo}
          onDeleteCategory={deleteCategoryWithUndo}
          onDeleteBag={handleDeleteBag}
          onOpenFill={() => setFillOpen(true)}
          onAnnounce={announce}
        />
        <FillDialog
          tripId={tripId}
          open={fillOpen}
          onOpenChange={setFillOpen}
          list={list}
        />
      </>
    );
  }

  const groupCategoriesCount = activeGroupCard?.categories.length ?? 0;
  const isEmptyList =
    list.categories.length === 0 &&
    groupCategoriesCount === 0 &&
    !addingCategory &&
    !showGroupError;
  const showBagNames = list.bags.length > 1;

  const handleCreateCategory = (name: string, shared: boolean) => {
    setAddingCategory(false);
    if (shared && showGroupCard) {
      const id = groupPacking.addCategory(name);
      if (id) {
        setOpenCategoryId(sharedOpenId(id));
      }
      return;
    }
    const id = crypto.randomUUID();
    run({ type: 'putCategory', id, name });
    setOpenCategoryId(id);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as ActiveDragPayload | undefined;
    if (data) {
      setActiveDrag(data);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    if (readOnly || !event.over) return;

    const overId = String(event.over.id);
    let targetBagId: string | null = null;
    if (overId === 'dock') {
      targetBagId = chosenBagId || null;
    } else if (overId.startsWith('bag:')) {
      targetBagId = overId.slice(4);
    }
    if (!targetBagId) return;

    const data = event.active.data.current as ActiveDragPayload | undefined;
    if (!data) return;

    if (data.type === 'item' && data.itemId) {
      run({ type: 'patchItem', id: data.itemId, bagId: targetBagId });
      const targetBagName = bagsById.get(targetBagId) ?? chosenBagName;
      if (targetBagName) {
        announce(
          t('packing.announcedPacked', { name: data.name, bag: targetBagName })
        );
      }
      if (overId === 'dock') {
        setDockBumpKey((n) => n + 1);
      }
    } else if (data.type === 'groupItem' && data.itemId) {
      groupPacking.packItem(data.itemId, targetBagId);
      const targetBagName = bagsById.get(targetBagId) ?? chosenBagName;
      if (targetBagName) {
        announce(
          t('packing.announcedPacked', { name: data.name, bag: targetBagName })
        );
      }
      if (overId === 'dock') {
        setDockBumpKey((n) => n + 1);
      }
    } else if (data.type === 'category' && data.categoryId) {
      packCategoryWithUndo(data.categoryId, targetBagId);
      if (overId === 'dock') {
        setDockBumpKey((n) => n + 1);
      }
    }
  };

  const handleDeleteCategoryDesktop = (categoryId: string) => {
    const idx = categoryRows.findIndex((entry) => entry.category.id === categoryId);
    const neighbor =
      idx >= 0 ? (categoryRows[idx + 1] ?? categoryRows[idx - 1]) : undefined;
    pendingCategoryFocusRef.current = {
      kind: 'personal',
      removedCategoryId: categoryId,
      targetSelector: neighbor
        ? `[data-category-header="${neighbor.category.id}"]`
        : null,
    };
    if (openCategoryId === categoryId) {
      setOpenCategoryId(null);
    }
    deleteCategoryWithUndo(categoryId);
  };

  const handleDeleteGroupCategoryDesktop = (categoryId: string) => {
    const idx = groupCategoryRows.findIndex(
      (entry) => entry.category.id === categoryId
    );
    const neighborGroup =
      idx >= 0
        ? (groupCategoryRows[idx + 1] ?? groupCategoryRows[idx - 1])
        : undefined;
    const firstPersonal = categoryRows[0];
    pendingCategoryFocusRef.current = {
      kind: 'group',
      removedCategoryId: categoryId,
      targetSelector: neighborGroup
        ? `[data-group-card-header="${neighborGroup.category.id}"]`
        : firstPersonal
          ? `[data-category-header="${firstPersonal.category.id}"]`
          : null,
    };
    if (openCategoryId === sharedOpenId(categoryId)) {
      setOpenCategoryId(null);
    }
    groupPacking.deleteCategory(categoryId);
  };

  return (
    <DndContext
      sensors={sensors}
      accessibility={{ announcements: dndAnnouncements }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDrag(null)}
    >
      {liveRegion}
      <div
        ref={desktopContainerRef}
        className="h-full min-h-0 overflow-y-auto atlas-scroll bg-[var(--canvas)]"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-[calc(1.5rem+var(--chrome-bottom))] space-y-5">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-[-0.015em] text-[var(--ink-primary)] truncate">
                {tripTitle}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                {t('timeline.packing')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <BagBar
                list={list}
                chosenBagId={chosenBagId}
                onChoose={setSelectedBagId}
                run={run}
                onDeleteBag={handleDeleteBag}
                getBagCount={getBagCount}
                disabled={readOnly}
                isDragging={Boolean(activeDrag)}
              />

              <Button
                size="sm"
                variant="secondary"
                disabled={readOnly}
                title={readOnly ? t('packing.needsConnection') : undefined}
                onClick={() => setFillOpen(true)}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{t('packing.fillList')}</span>
              </Button>

              <div className="relative flex items-center w-52 max-w-full">
                <Search
                  className="h-4 w-4 text-[var(--ink-muted)] absolute start-2.5 pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  data-packing-search="true"
                  type="search"
                  inputSize="sm"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('packing.search')}
                  aria-label={t('packing.search')}
                  className="ps-8"
                />
              </div>

              <Switch
                id={switchId}
                checked={showPacked}
                onCheckedChange={setShowPacked}
                label={t('packing.showPacked')}
                className="min-h-9 py-0 gap-2"
              />
            </div>
          </header>

          {readOnly && (
            <div
              role="status"
              className="px-3.5 py-2 rounded-[var(--radius-control)] bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] text-xs font-medium flex items-center gap-2"
            >
              <CloudOff className="h-3.5 w-3.5 shrink-0" />
              <span>{t('packing.offline')}</span>
            </div>
          )}

          {isEmptyList ? (
            <EmptyState
              icon={<Luggage className="h-6 w-6" />}
              title={t('packing.emptyTitle')}
              description={t('packing.emptyDescription')}
              action={
                <Button
                  data-packing-add-category="true"
                  variant="primary"
                  disabled={readOnly}
                  onClick={() => setAddingCategory(true)}
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('packing.addCategory')}</span>
                </Button>
              }
              secondaryAction={
                <Button
                  variant="secondary"
                  disabled={readOnly}
                  title={readOnly ? t('packing.needsConnection') : undefined}
                  onClick={() => setFillOpen(true)}
                >
                  <Layers className="h-4 w-4" />
                  <span>{t('packing.fillList')}</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_224px] lg:grid-cols-[minmax(0,1fr)_236px] gap-6 items-start">
              <div className="min-w-0 space-y-4">
                {trimmedQuery &&
                categoryRows.length === 0 &&
                groupCategoryRows.length === 0 ? (
                  hiddenMatches > 0 ? (
                    <div className="atlas-card px-5 py-6 text-center space-y-3">
                      <p className="text-sm text-[var(--ink-secondary)]">
                        {t('packing.hiddenMatches', { count: hiddenMatches })}
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setShowPacked(true)}
                      >
                        {t('packing.showPackedAction')}
                      </Button>
                    </div>
                  ) : (
                    <EmptyState
                      icon={<Search className="h-6 w-6" />}
                      title={t('packing.noMatches', { query: trimmedQuery })}
                    />
                  )
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 grid-flow-dense gap-3 items-start">
                      {groupCategoryRows.map(({ category, visible }) => {
                        const openId = sharedOpenId(category.id);
                        return (
                          <GroupPackingCard
                            key={category.id}
                            category={category}
                            visible={visible}
                            query={query}
                            isOpen={openCategoryId === openId}
                            chosenBagName={chosenBagName}
                            bagsById={bagsById}
                            showBagNames={showBagNames}
                            readOnly={readOnly}
                            sharingCategoryIds={groupPacking.sharingCategoryIds}
                            onToggleOpen={() =>
                              setOpenCategoryId((prev) =>
                                prev === openId ? null : openId
                              )
                            }
                            onRenameCategory={groupPacking.renameCategory}
                            onUnshareCategory={handleUnshareCategory}
                            onDeleteCategory={handleDeleteGroupCategoryDesktop}
                            onAddItem={groupPacking.addItem}
                            onRenameItem={groupPacking.renameItem}
                            onClaimItem={handleClaimGroupItem}
                            onHandBackItem={handleHandBackGroupItem}
                            onPackItem={handlePackGroupItem}
                            onUnpackItem={handleUnpackGroupItem}
                            onDeleteItem={groupPacking.deleteItem}
                          />
                        );
                      })}

                      {showGroupError && (
                        <GroupPackingErrorCard
                          onRetry={() => void groupPacking.refetch()}
                        />
                      )}

                      {categoryRows.map(({ category, visible }) => (
                        <PackingCard
                          key={category.id}
                          category={category}
                          visible={visible}
                          isOpen={openCategoryId === category.id}
                          showPacked={showPacked}
                          chosenBagName={chosenBagName}
                          bagsById={bagsById}
                          showBagNames={showBagNames}
                          readOnly={readOnly}
                          canShare={showGroupCard && !readOnly}
                          sharingCategoryIds={groupPacking.sharingCategoryIds}
                          onToggleOpen={() =>
                            setOpenCategoryId((prev) =>
                              prev === category.id ? null : category.id
                            )
                          }
                          onRenameCategory={(id, name) =>
                            run({ type: 'putCategory', id, name })
                          }
                          onPackCategory={(id) => {
                            if (!chosenBagId) return;
                            packCategoryWithUndo(id, chosenBagId);
                          }}
                          onShareCategory={handleShareCategory}
                          onDeleteCategory={handleDeleteCategoryDesktop}
                          onAddItem={(categoryId, name) =>
                            run({
                              type: 'putItem',
                              id: crypto.randomUUID(),
                              categoryId,
                              name,
                            })
                          }
                          onRenameItem={(id, name) =>
                            run({ type: 'patchItem', id, name })
                          }
                          onPackItem={(id) => {
                            if (!chosenBagId) return;
                            run({ type: 'patchItem', id, bagId: chosenBagId });
                            const itemName = itemsById.get(id);
                            if (itemName && chosenBagName) {
                              announce(
                                t('packing.announcedPacked', {
                                  name: itemName,
                                  bag: chosenBagName,
                                })
                              );
                            }
                          }}
                          onUnpackItem={(id) => {
                            run({ type: 'patchItem', id, bagId: null });
                            const itemName = itemsById.get(id);
                            if (itemName) {
                              announce(
                                t('packing.announcedUnpacked', { name: itemName })
                              );
                            }
                          }}
                          onDeleteItem={deleteItemWithUndo}
                        />
                      ))}

                      {addingCategory && !trimmedQuery && (
                        <DraftCategoryCard
                          allowShared={showGroupCard}
                          onCommit={handleCreateCategory}
                          onCancel={() => setAddingCategory(false)}
                        />
                      )}

                      {!trimmedQuery && !addingCategory && (
                        <button
                          type="button"
                          data-packing-add-category="true"
                          disabled={readOnly}
                          onClick={() => setAddingCategory(true)}
                          className="min-h-12 px-4 rounded-[var(--radius-card)] border-[1.5px] border-dashed border-[var(--border-strong)] text-sm font-semibold text-[var(--ink-secondary)] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors hover:border-[var(--route-primary)] hover:text-[var(--route-ink)] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Plus className="h-4 w-4 shrink-0" />
                          <span>{t('packing.addCategory')}</span>
                        </button>
                      )}
                    </div>

                    {hiddenMatches > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-secondary)]">
                        <span>{t('packing.hiddenMatches', { count: hiddenMatches })}</span>
                        <button
                          type="button"
                          onClick={() => setShowPacked(true)}
                          className="font-semibold text-[var(--route-ink)] underline underline-offset-2 cursor-pointer hover:text-[var(--route-primary-hover)]"
                        >
                          {t('packing.showPackedAction')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <PackingDock
                list={list}
                chosenBagId={chosenBagId}
                packedCount={combinedPackedCount}
                totalCount={combinedTotalCount}
                bumpKey={dockBumpKey}
                disabled={readOnly}
                isDragging={Boolean(activeDrag)}
              />
            </div>
          )}
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeDrag ? (
          <div className="atlas-popover px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] -rotate-1 pointer-events-none select-none">
            {activeDrag.name}
          </div>
        ) : null}
      </DragOverlay>

      <FillDialog
        tripId={tripId}
        open={fillOpen}
        onOpenChange={setFillOpen}
        list={list}
      />
    </DndContext>
  );
}
