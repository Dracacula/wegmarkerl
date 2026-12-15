import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  CloudOff,
  Layers,
  Luggage,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
  User,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  GroupPackingCardDto,
  GroupPackingCategoryDto,
  GroupPackingItemDto,
  PackingCategoryDto,
  PackingItemDto,
  PackingListDto,
} from '@/lib/types';
import { getInitials } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  Button,
  Drawer,
  EmptyState,
  FieldLabel,
  IconButton,
  Input,
  Switch,
} from '@/components/ui';
import { MAX_PACKING_BAGS } from './BagBar';
import { GroupPackingErrorCard } from './GroupPackingCard';
import { allGroupItems, visibleGroupItems } from './groupPackingModel';
import { bagCount, cleanPackingName, type PackingOp } from './packingModel';
import { SwipeRow } from './SwipeRow';

export interface PackingPhoneListProps {
  list: PackingListDto;
  categoryRows: Array<{
    category: PackingCategoryDto;
    visible: PackingItemDto[];
  }>;
  query: string;
  onQueryChange: (query: string) => void;
  showPacked: boolean;
  onShowPackedChange: (show: boolean) => void;
  hiddenMatches: number;
  chosenBagId: string;
  chosenBagName: string;
  onChooseBag: (bagId: string) => void;
  bagsById: Map<string, string>;
  packedCount?: number;
  totalCount?: number;
  getBagCount?: (bagId: string) => number;
  showGroupCard?: boolean;
  groupCard?: GroupPackingCardDto;
  groupError?: boolean;
  onRetryGroup?: () => void;
  groupCategoryRows?: Array<{
    category: GroupPackingCategoryDto;
    visible: GroupPackingItemDto[];
  }>;
  onAddGroupCategory?: (name: string) => void;
  onRenameGroupCategory?: (categoryId: string, name: string) => void;
  onDeleteGroupCategory?: (categoryId: string) => void;
  onShareCategory?: (categoryId: string) => void;
  onUnshareGroupCategory?: (categoryId: string) => void;
  sharingCategoryIds?: ReadonlySet<string>;
  onAddGroupItem?: (categoryId: string, name: string) => void;
  onRenameGroupItem?: (id: string, name: string) => void;
  onClaimGroupItem?: (id: string) => void;
  onHandBackGroupItem?: (id: string) => void;
  onPackGroupItem?: (id: string) => void;
  onUnpackGroupItem?: (id: string) => void;
  onDeleteGroupItem?: (id: string) => void;
  readOnly: boolean;
  run: (op: PackingOp) => void;
  onPackCategory: (categoryId: string, bagId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onDeleteBag: (bagId: string) => void;
  onOpenFill?: () => void;
  onAnnounce?: (message: string) => void;
}

type PendingPhoneFocus =
  | {
      kind: 'item';
      removedItemId: string;
      categoryId: string;
      targetItemId: string | null;
      action: 'pack' | 'open';
    }
  | {
      kind: 'groupItem';
      removedItemId: string;
      categoryId: string;
      targetItemId: string | null;
    }
  | {
      kind: 'groupCategory';
      removedCategoryId: string;
      targetSelector: string | null;
    }
  | {
      kind: 'category';
      removedCategoryId: string;
      targetCategoryId: string | null;
    }
  | {
      kind: 'bag';
      removedBagId: string;
      targetBagId: string | null;
    };

type PhoneDrawerState =
  | { type: 'item'; itemId: string }
  | { type: 'groupItem'; itemId: string }
  | { type: 'groupCategory'; categoryId: string }
  | { type: 'category'; categoryId: string }
  | { type: 'bag'; bagId: string }
  | { type: 'addBag' }
  | null;

function GroupSectionAddItemForm({
  categoryId,
  categoryName,
  readOnly,
  onAdd,
}: {
  categoryId: string;
  categoryName: string;
  readOnly: boolean;
  onAdd: (categoryId: string, name: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleaned = cleanPackingName(draft);
    if (!cleaned) return;
    onAdd(categoryId, cleaned);
    setDraft('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="px-3 py-2.5 bg-[var(--surface)]/40 border-t border-[var(--packing-group-border)]/50 flex items-center gap-2"
    >
      <Input
        data-phone-group-add={categoryId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t('packing.addTo', { category: categoryName })}
        aria-label={t('packing.addTo', { category: categoryName })}
        maxLength={80}
        disabled={readOnly}
        className="h-11 flex-1 min-w-0"
      />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        disabled={readOnly || !cleanPackingName(draft)}
        className="h-11 px-3.5 shrink-0"
      >
        <Plus className="h-4 w-4" />
        <span>{t('app.add')}</span>
      </Button>
    </form>
  );
}

function SectionAddItemForm({
  categoryId,
  categoryName,
  readOnly,
  onAdd,
}: {
  categoryId: string;
  categoryName: string;
  readOnly: boolean;
  onAdd: (categoryId: string, name: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleaned = cleanPackingName(draft);
    if (!cleaned) return;
    onAdd(categoryId, cleaned);
    setDraft('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="px-3 py-2.5 bg-[var(--surface-inset)]/45 border-t border-[var(--border-subtle)] flex items-center gap-2"
    >
      <Input
        data-phone-category-add={categoryId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t('packing.addTo', { category: categoryName })}
        aria-label={t('packing.addTo', { category: categoryName })}
        maxLength={80}
        disabled={readOnly}
        className="h-11 flex-1 min-w-0"
      />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        disabled={readOnly || !cleanPackingName(draft)}
        className="h-11 px-3.5 shrink-0"
      >
        <Plus className="h-4 w-4" />
        <span>{t('app.add')}</span>
      </Button>
    </form>
  );
}

function AddCategoryInlineForm({
  allowShared = false,
  onCommit,
  onCancel,
}: {
  allowShared?: boolean;
  onCommit: (name: string, shared: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const sharedSwitchId = useId();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanPackingName(name);
    if (!cleaned) {
      onCancel();
      return;
    }
    onCommit(cleaned, allowShared && shared);
  };

  return (
    <div
      className={cn(
        'p-3 space-y-2.5 transition-colors',
        allowShared && shared
          ? 'bg-[var(--packing-group-bg)] border border-[var(--packing-group-border)] rounded-[var(--radius-card)] shadow-[var(--elevation-card)]'
          : 'atlas-card'
      )}
    >
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Input
          ref={inputRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
          placeholder={t('packing.categoryName')}
          aria-label={t('packing.categoryName')}
          maxLength={80}
          className="h-11 flex-1 min-w-0"
        />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={!cleanPackingName(name)}
          className="h-11 px-3.5 shrink-0"
        >
          {t('app.add')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
          className="h-11 px-3 shrink-0"
        >
          {t('app.cancel')}
        </Button>
      </form>
      {allowShared && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
          <Switch
            id={sharedSwitchId}
            checked={shared}
            onCheckedChange={setShared}
            label={t('packing.sharedWithTrip')}
            className="min-h-11 py-0 gap-2.5"
          />
        </div>
      )}
    </div>
  );
}

export function PackingPhoneList({
  list,
  categoryRows,
  query,
  onQueryChange,
  showPacked,
  onShowPackedChange,
  hiddenMatches,
  chosenBagId,
  chosenBagName,
  onChooseBag,
  bagsById,
  packedCount,
  totalCount,
  getBagCount,
  showGroupCard = false,
  groupCard,
  groupError = false,
  onRetryGroup,
  groupCategoryRows: groupCategoryRowsProp,
  onAddGroupCategory,
  onRenameGroupCategory,
  onDeleteGroupCategory,
  onShareCategory,
  onUnshareGroupCategory,
  sharingCategoryIds,
  onAddGroupItem,
  onRenameGroupItem,
  onClaimGroupItem,
  onHandBackGroupItem,
  onPackGroupItem,
  onUnpackGroupItem,
  onDeleteGroupItem,
  readOnly,
  run,
  onPackCategory,
  onDeleteItem,
  onDeleteCategory,
  onDeleteBag,
  onOpenFill,
  onAnnounce,
}: PackingPhoneListProps) {
  const { t } = useTranslation();
  const drawerFormId = useId();
  const drawerInputId = useId();

  const [addingCategory, setAddingCategory] = useState(false);

  useEffect(() => {
    if (readOnly && addingCategory) {
      setAddingCategory(false);
    }
  }, [addingCategory, readOnly]);
  const [drawer, setDrawer] = useState<PhoneDrawerState>(null);
  const [drawerDraft, setDrawerDraft] = useState('');
  const drawerInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<PendingPhoneFocus | null>(null);
  const drawerClosedByDeleteRef = useRef(false);

  const trimmedQuery = query.trim();
  const showBagNames = list.bags.length > 1;
  const showBagChips = list.bags.length >= 2;
  const atBagLimit = list.bags.length >= MAX_PACKING_BAGS;
  const effectiveGroupCategoryRows =
    groupCategoryRowsProp ??
    (showGroupCard && groupCard
      ? groupCard.categories
          .map((category) => ({
            category,
            visible: visibleGroupItems(category.items, query),
          }))
          .filter((entry) => !trimmedQuery || entry.visible.length > 0)
      : []);
  const hasGroupError = Boolean(
    showGroupCard && !groupCard && groupError && !trimmedQuery
  );
  const groupCategoriesCount = groupCard?.categories.length ?? 0;
  const isEmptyList =
    list.categories.length === 0 &&
    groupCategoriesCount === 0 &&
    !addingCategory &&
    !hasGroupError;
  const effectivePackedCount = packedCount ?? list.packedCount;
  const effectiveTotalCount = totalCount ?? list.totalCount;
  const progressRatio =
    effectiveTotalCount > 0 ? effectivePackedCount / effectiveTotalCount : 0;

  // Resolve active drawer target against live list data
  const drawerItem =
    drawer?.type === 'item'
      ? list.categories.flatMap((c) => c.items).find((i) => i.id === drawer.itemId)
      : undefined;
  const drawerGroupItem =
    drawer?.type === 'groupItem'
      ? allGroupItems(groupCard).find((i) => i.id === drawer.itemId)
      : undefined;
  const drawerGroupCategory =
    drawer?.type === 'groupCategory'
      ? groupCard?.categories.find((c) => c.id === drawer.categoryId)
      : undefined;
  const drawerCategory =
    drawer?.type === 'category'
      ? list.categories.find((c) => c.id === drawer.categoryId)
      : undefined;
  const drawerBag =
    drawer?.type === 'bag'
      ? list.bags.find((b) => b.id === drawer.bagId)
      : undefined;

  const isDrawerOpen =
    drawer !== null &&
    (drawer.type === 'addBag' ||
      (drawer.type === 'item' && Boolean(drawerItem)) ||
      (drawer.type === 'groupItem' && Boolean(drawerGroupItem)) ||
      (drawer.type === 'groupCategory' && Boolean(drawerGroupCategory)) ||
      (drawer.type === 'category' && Boolean(drawerCategory)) ||
      (drawer.type === 'bag' && Boolean(drawerBag)));

  // Shared names follow the delete rule (creator, bringer, or Editor/Owner);
  // other members can still open the drawer to claim or hand back.
  const drawerNameLocked =
    (drawer?.type === 'groupItem' && drawerGroupItem
      ? !drawerGroupItem.canDelete
      : false) ||
    (drawer?.type === 'groupCategory' && drawerGroupCategory
      ? !drawerGroupCategory.canDelete
      : false);

  useEffect(() => {
    if (isDrawerOpen) {
      const timer = window.setTimeout(() => {
        drawerInputRef.current?.focus();
        drawerInputRef.current?.select();
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [isDrawerOpen, drawer]);

  const openItemDrawer = (item: PackingItemDto) => {
    if (readOnly) return;
    setDrawerDraft(item.name);
    setDrawer({ type: 'item', itemId: item.id });
  };

  const openGroupItemDrawer = (item: GroupPackingItemDto) => {
    if (readOnly) return;
    setDrawerDraft(item.name);
    setDrawer({ type: 'groupItem', itemId: item.id });
  };

  const openGroupCategoryDrawer = (category: GroupPackingCategoryDto) => {
    if (readOnly) return;
    setDrawerDraft(category.name);
    setDrawer({ type: 'groupCategory', categoryId: category.id });
  };

  const openCategoryDrawer = (category: PackingCategoryDto) => {
    if (readOnly) return;
    setDrawerDraft(category.name);
    setDrawer({ type: 'category', categoryId: category.id });
  };

  const openBagDrawer = (bagId: string, bagName: string) => {
    if (readOnly) return;
    setDrawerDraft(bagName);
    setDrawer({ type: 'bag', bagId });
  };

  const openAddBagDrawer = () => {
    if (readOnly || atBagLimit) return;
    setDrawerDraft('');
    setDrawer({ type: 'addBag' });
  };

  const closeDrawer = () => setDrawer(null);

  const handleDrawerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !drawer) return;
    if (drawerNameLocked) {
      closeDrawer();
      return;
    }
    const cleaned = cleanPackingName(drawerDraft);
    if (!cleaned) return;

    if (drawer.type === 'item' && drawerItem) {
      if (cleaned !== drawerItem.name) {
        run({ type: 'patchItem', id: drawerItem.id, name: cleaned });
      }
      closeDrawer();
    } else if (drawer.type === 'groupItem' && drawerGroupItem) {
      if (cleaned !== drawerGroupItem.name) {
        onRenameGroupItem?.(drawerGroupItem.id, cleaned);
      }
      closeDrawer();
    } else if (drawer.type === 'groupCategory' && drawerGroupCategory) {
      if (cleaned !== drawerGroupCategory.name) {
        onRenameGroupCategory?.(drawerGroupCategory.id, cleaned);
      }
      closeDrawer();
    } else if (drawer.type === 'category' && drawerCategory) {
      if (cleaned !== drawerCategory.name) {
        run({ type: 'putCategory', id: drawerCategory.id, name: cleaned });
      }
      closeDrawer();
    } else if (drawer.type === 'bag' && drawerBag) {
      if (cleaned !== drawerBag.name) {
        run({ type: 'putBag', id: drawerBag.id, name: cleaned });
      }
      closeDrawer();
    } else if (drawer.type === 'addBag') {
      const id = crypto.randomUUID();
      run({ type: 'putBag', id, name: cleaned });
      onChooseBag(id);
      closeDrawer();
    }
  };

  const handleCreateCategory = (name: string, shared: boolean) => {
    setAddingCategory(false);
    if (shared && showGroupCard && onAddGroupCategory) {
      onAddGroupCategory(name);
      return;
    }
    const id = crypto.randomUUID();
    run({ type: 'putCategory', id, name });
  };

  const resolveAndFocusPending = (pending: PendingPhoneFocus): boolean => {
    const container = containerRef.current;
    if (!container) return false;

    let target: HTMLElement | null = null;
    if (pending.kind === 'item') {
      target =
        (pending.targetItemId
          ? container.querySelector<HTMLElement>(
              `[data-phone-item-id="${pending.targetItemId}"][data-phone-item-action="${pending.action}"]`
            )
          : null) ??
        container.querySelector<HTMLElement>(
          `[data-phone-category-add="${pending.categoryId}"]`
        ) ??
        container.querySelector<HTMLElement>(
          `[data-phone-category-menu="${pending.categoryId}"]`
        ) ??
        container.querySelector<HTMLElement>('[data-phone-search="true"]');
    } else if (pending.kind === 'groupItem') {
      target =
        (pending.targetItemId
          ? container.querySelector<HTMLElement>(
              `[data-phone-group-item-id="${pending.targetItemId}"][data-phone-group-item-action="open"]`
            )
          : null) ??
        container.querySelector<HTMLElement>(
          `[data-phone-group-add="${pending.categoryId}"]`
        ) ??
        container.querySelector<HTMLElement>(
          `[data-phone-group-category-menu="${pending.categoryId}"]`
        ) ??
        container.querySelector<HTMLElement>('[data-phone-search="true"]');
    } else if (pending.kind === 'groupCategory') {
      target =
        (pending.targetSelector
          ? container.querySelector<HTMLElement>(pending.targetSelector)
          : null) ??
        container.querySelector<HTMLElement>('[data-phone-add-category="true"]') ??
        container.querySelector<HTMLElement>('[data-phone-search="true"]');
    } else if (pending.kind === 'category') {
      target =
        (pending.targetCategoryId
          ? container.querySelector<HTMLElement>(
              `[data-phone-category-menu="${pending.targetCategoryId}"]`
            )
          : null) ??
        container.querySelector<HTMLElement>('[data-phone-add-category="true"]') ??
        container.querySelector<HTMLElement>('[data-phone-search="true"]');
    } else if (pending.kind === 'bag') {
      target =
        (pending.targetBagId
          ? container.querySelector<HTMLElement>(
              `[data-phone-bag-id="${pending.targetBagId}"]`
            )
          : null) ??
        container.querySelector<HTMLElement>('[data-phone-add-bag="true"]') ??
        container.querySelector<HTMLElement>('[data-phone-search="true"]');
    }

    if (target) {
      target.focus();
      return true;
    }
    return false;
  };

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;

    if (pending.kind === 'item') {
      const catEntry = categoryRows.find(
        (entry) => entry.category.id === pending.categoryId
      );
      if (catEntry?.visible.some((i) => i.id === pending.removedItemId)) {
        return;
      }
    } else if (pending.kind === 'groupItem') {
      const catEntry = effectiveGroupCategoryRows.find(
        (entry) => entry.category.id === pending.categoryId
      );
      if (catEntry?.visible.some((i) => i.id === pending.removedItemId)) {
        return;
      }
    } else if (pending.kind === 'groupCategory') {
      if (
        effectiveGroupCategoryRows.some(
          (entry) => entry.category.id === pending.removedCategoryId
        )
      ) {
        return;
      }
    } else if (pending.kind === 'category') {
      if (categoryRows.some((entry) => entry.category.id === pending.removedCategoryId)) {
        return;
      }
    } else if (pending.kind === 'bag') {
      if (list.bags.some((b) => b.id === pending.removedBagId)) {
        return;
      }
    }

    pendingFocusRef.current = null;
    resolveAndFocusPending(pending);
  }, [categoryRows, effectiveGroupCategoryRows, list.bags]);

  const handlePackItem = (
    item: PackingItemDto,
    categoryId: string,
    preserveFocus: boolean
  ) => {
    if (readOnly || !chosenBagId) return;
    if (preserveFocus && !showPacked) {
      const catEntry = categoryRows.find((entry) => entry.category.id === categoryId);
      const vis = catEntry?.visible ?? [];
      const idx = vis.findIndex((i) => i.id === item.id);
      const neighbor = idx >= 0 ? (vis[idx + 1] ?? vis[idx - 1]) : undefined;
      pendingFocusRef.current = {
        kind: 'item',
        removedItemId: item.id,
        categoryId,
        targetItemId: neighbor?.id ?? null,
        action: 'pack',
      };
    }
    run({ type: 'patchItem', id: item.id, bagId: chosenBagId });
    if (chosenBagName) {
      onAnnounce?.(
        t('packing.announcedPacked', { name: item.name, bag: chosenBagName })
      );
    }
  };

  const handleUnpackItem = (item: PackingItemDto) => {
    if (readOnly) return;
    run({ type: 'patchItem', id: item.id, bagId: null });
    onAnnounce?.(t('packing.announcedUnpacked', { name: item.name }));
  };

  const drawerUnpackedCount = drawerCategory
    ? drawerCategory.items.filter((i) => i.bagId === null).length
    : 0;

  let drawerTitle = '';
  let drawerFieldLabel = '';
  let drawerPlaceholder = '';
  let drawerPrimaryLabel = t('app.save');

  if (drawer?.type === 'item') {
    drawerTitle = t('packing.thing');
    drawerFieldLabel = t('packing.itemName');
    drawerPlaceholder = t('packing.itemName');
  } else if (drawer?.type === 'groupItem') {
    drawerTitle = t('packing.groupItem');
    drawerFieldLabel = t('packing.itemName');
    drawerPlaceholder = t('packing.itemName');
  } else if (drawer?.type === 'groupCategory') {
    drawerTitle = t('packing.category');
    drawerFieldLabel = t('packing.categoryName');
    drawerPlaceholder = t('packing.categoryName');
  } else if (drawer?.type === 'category') {
    drawerTitle = t('packing.category');
    drawerFieldLabel = t('packing.categoryName');
    drawerPlaceholder = t('packing.categoryName');
  } else if (drawer?.type === 'bag') {
    drawerTitle = t('packing.bag');
    drawerFieldLabel = t('packing.bagName');
    drawerPlaceholder = t('packing.bagName');
  } else if (drawer?.type === 'addBag') {
    drawerTitle = t('packing.addBag');
    drawerFieldLabel = t('packing.bagName');
    drawerPlaceholder = t('packing.bagName');
    drawerPrimaryLabel = t('app.add');
  }

  return (
    <div ref={containerRef} className="h-full min-h-0 flex flex-col bg-[var(--canvas)]">
      <header className="shrink-0 bg-[var(--surface)] border-b border-[var(--border-subtle)]">
        <div className="px-4 py-2.5 flex items-center gap-2">
          <div className="relative flex items-center flex-1 min-w-0">
            <Search
              className="h-4 w-4 text-[var(--ink-muted)] absolute start-3 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              data-phone-search="true"
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={t('packing.search')}
              aria-label={t('packing.search')}
              className="ps-9 h-11"
            />
          </div>

          <button
            type="button"
            aria-pressed={showPacked}
            onClick={() => onShowPackedChange(!showPacked)}
            className={cn(
              'min-h-11 px-3 rounded-[var(--radius-control)] border border-transparent text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 select-none cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none',
              showPacked
                ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1.5px_var(--route-primary)]'
                : 'bg-[var(--surface)] text-[var(--ink-secondary)] shadow-[inset_0_0_0_1px_var(--border-input)] hover:bg-[var(--surface-hover)]'
            )}
          >
            <Check
              aria-hidden="true"
              className={cn('h-3.5 w-3.5 shrink-0', !showPacked && 'opacity-45')}
            />
            <span>{t('packing.packed')}</span>
          </button>

          <IconButton
            aria-label={t('packing.fillList')}
            title={t('packing.fillList')}
            disabled={readOnly || !onOpenFill}
            aria-disabled={readOnly || !onOpenFill ? 'true' : undefined}
            onClick={onOpenFill}
            className="h-11 w-11 shrink-0 bg-[var(--surface)] border border-transparent shadow-[inset_0_0_0_1px_var(--border-input)] text-[var(--ink-secondary)]"
          >
            <Layers className="h-4 w-4" />
          </IconButton>
        </div>

        {showBagChips && (
          <div
            role="group"
            aria-label={t('packing.bags')}
            className="px-4 pb-2.5 flex items-center gap-2 overflow-x-auto atlas-scroll"
          >
            {list.bags.map((bag) => {
              const selected = bag.id === chosenBagId;
              return (
                <button
                  key={bag.id}
                  type="button"
                  data-phone-bag-id={bag.id}
                  aria-pressed={selected}
                  aria-haspopup={selected ? 'dialog' : undefined}
                  onClick={() => {
                    if (selected) {
                      openBagDrawer(bag.id, bag.name);
                    } else {
                      onChooseBag(bag.id);
                    }
                  }}
                  className={cn(
                    'min-h-11 px-3.5 rounded-[var(--radius-pill)] border border-transparent text-[13px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-2 select-none cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none',
                    selected
                      ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1.5px_var(--route-primary)]'
                      : 'bg-[var(--surface)] text-[var(--ink-secondary)] shadow-[inset_0_0_0_1px_var(--border-input)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <span className="truncate max-w-[140px]">{bag.name}</span>
                  <span
                    className={cn(
                      'font-numeric text-xs font-medium tabular-nums',
                      selected ? 'text-[var(--route-ink)]' : 'text-[var(--ink-muted)]'
                    )}
                  >
                    {getBagCount ? getBagCount(bag.id) : bagCount(list, bag.id)}
                  </span>
                  {selected && !readOnly && (
                    <Pencil
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 opacity-70"
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              disabled={readOnly || atBagLimit}
              onClick={openAddBagDrawer}
              className="min-h-11 px-3.5 rounded-[var(--radius-pill)] shrink-0 border border-dashed border-[var(--border-strong)] text-[13px] font-semibold text-[var(--ink-secondary)] inline-flex items-center gap-1.5 select-none cursor-pointer transition-colors hover:border-[var(--route-primary)] hover:text-[var(--route-ink)] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('packing.bag')}</span>
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto atlas-scroll px-4 py-4 space-y-4">
        {readOnly && (
          <div
            role="status"
            className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] text-xs font-medium flex items-center gap-2"
          >
            <CloudOff className="h-4 w-4 shrink-0" />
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
                data-phone-add-category="true"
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
                disabled={readOnly || !onOpenFill}
                aria-disabled={readOnly || !onOpenFill ? 'true' : undefined}
                onClick={onOpenFill}
              >
                <Layers className="h-4 w-4" />
                <span>{t('packing.fillList')}</span>
              </Button>
            }
          />
        ) : trimmedQuery &&
          categoryRows.length === 0 &&
          effectiveGroupCategoryRows.length === 0 ? (
          hiddenMatches > 0 ? (
            <div className="atlas-card px-5 py-6 text-center space-y-3">
              <p className="text-sm text-[var(--ink-secondary)]">
                {t('packing.hiddenMatches', { count: hiddenMatches })}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onShowPackedChange(true)}
                className="min-h-11"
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
            {hasGroupError && (
              <GroupPackingErrorCard onRetry={() => onRetryGroup?.()} />
            )}

            {effectiveGroupCategoryRows.map(({ category, visible: groupItems }) => {
              const total = category.items.length;
              const coveredRatio =
                total > 0
                  ? Math.max(0, total - category.unclaimedCount) / total
                  : 0;

              return (
                <section
                  key={category.id}
                  aria-label={category.name}
                  data-phone-group-section={category.id}
                  className="bg-[var(--packing-group-bg)] border border-[var(--packing-group-border)] rounded-[var(--radius-card)] shadow-[var(--elevation-card)] overflow-hidden"
                >
                  <div className="flex items-center gap-2 ps-3.5 pe-1.5 min-h-12">
                    <Users
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[var(--route-ink)]"
                    />
                    <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap py-2">
                      <h3 className="text-[15px] font-semibold text-[var(--ink-primary)] break-words">
                        {category.name}
                      </h3>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-pill)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-[11px] font-semibold leading-none shrink-0">
                        {t('packing.sharedBadge')}
                      </span>
                    </div>
                    {category.unclaimedCount > 0 ? (
                      <span className="font-numeric text-xs font-semibold tabular-nums shrink-0 text-[var(--walk-ink)]">
                        {t('packing.groupOpenCount', {
                          count: category.unclaimedCount,
                        })}
                      </span>
                    ) : total > 0 ? (
                      <span className="text-xs font-medium shrink-0 text-[var(--route-ink)]">
                        {t('packing.groupAllCovered')}
                      </span>
                    ) : (
                      <span className="font-numeric text-xs font-medium tabular-nums shrink-0 text-[var(--ink-muted)]">
                        0
                      </span>
                    )}
                    <IconButton
                      data-phone-group-category-menu={category.id}
                      aria-label={t('packing.categoryActions', {
                        category: category.name,
                      })}
                      disabled={readOnly}
                      onClick={() => openGroupCategoryDrawer(category)}
                      className="h-11 w-11 shrink-0 text-[var(--ink-muted)]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </IconButton>
                  </div>

                  <div
                    className="h-[3px] w-full bg-[var(--packing-group-border)]/40 overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full w-full bg-[var(--route-primary)] origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
                      style={{ transform: `scaleX(${coveredRatio})` }}
                    />
                  </div>

                {groupItems.length > 0 ? (
                  <ul className="m-0 p-0 list-none divide-y divide-[var(--packing-group-border)]/50">
                    {groupItems.map((item) => {
                      const bagName =
                        item.isBroughtByMe && item.bagId
                          ? bagsById.get(item.bagId)
                          : undefined;
                      const isUnclaimed = item.broughtByUserId === null;
                      const bringerName = item.broughtByDisplayName ?? '';

                      if (item.isBroughtByMe) {
                        return (
                          <li key={item.id}>
                            <SwipeRow
                              tinted
                              packed={item.isPacked}
                              disabled={readOnly}
                              packLabel={t('packing.into', { bag: chosenBagName })}
                              unpackLabel={t('packing.takeOutShort')}
                              onCommit={(outcome) => {
                                if (outcome === 'pack') {
                                  onPackGroupItem?.(item.id);
                                } else {
                                  onUnpackGroupItem?.(item.id);
                                }
                              }}
                            >
                              <div className="flex items-center gap-1 ps-3.5 pe-1.5 min-h-[52px]">
                                <button
                                  type="button"
                                  data-phone-group-item-id={item.id}
                                  data-phone-group-item-action="open"
                                  disabled={readOnly}
                                  onClick={() => openGroupItemDrawer(item)}
                                  className="flex-1 min-w-0 min-h-11 py-2 text-start rounded-[var(--radius-inner)] cursor-pointer disabled:cursor-default"
                                >
                                  <span
                                    className={cn(
                                      'block text-[15px] leading-snug break-words',
                                      item.isPacked
                                        ? 'font-normal line-through decoration-[var(--ink-faint)] text-[var(--ink-muted)]'
                                        : 'font-medium text-[var(--ink-primary)]'
                                    )}
                                  >
                                    {item.name}
                                  </span>
                                  <span className="flex items-center gap-1.5 text-xs font-normal mt-0.5">
                                    <span className="font-semibold text-[var(--route-ink)]">
                                      {t('packing.groupYou')}
                                    </span>
                                    {item.isPacked && showBagNames && bagName && (
                                      <span className="text-[var(--ink-muted)] truncate">
                                        {bagName}
                                      </span>
                                    )}
                                  </span>
                                </button>

                                {item.isPacked ? (
                                  <IconButton
                                    data-phone-group-item-id={item.id}
                                    data-phone-group-item-action="unpack"
                                    aria-label={t('packing.takeOut', {
                                      name: item.name,
                                    })}
                                    title={t('packing.takeOut', { name: item.name })}
                                    disabled={readOnly}
                                    onClick={() => onUnpackGroupItem?.(item.id)}
                                    className="h-11 w-11 shrink-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                  >
                                    <Undo2 className="h-4 w-4" />
                                  </IconButton>
                                ) : (
                                  <IconButton
                                    data-phone-group-item-id={item.id}
                                    data-phone-group-item-action="pack"
                                    aria-label={t('packing.pack', {
                                      name: item.name,
                                      bag: chosenBagName,
                                    })}
                                    title={t('packing.pack', {
                                      name: item.name,
                                      bag: chosenBagName,
                                    })}
                                    disabled={readOnly}
                                    onClick={() => onPackGroupItem?.(item.id)}
                                    className="h-11 w-11 shrink-0 text-[var(--route-ink)] bg-[var(--route-primary-soft)]/70 hover:bg-[var(--route-primary-soft)]"
                                  >
                                    <Briefcase className="h-4 w-4" />
                                  </IconButton>
                                )}
                              </div>
                            </SwipeRow>
                          </li>
                        );
                      }

                      if (isUnclaimed) {
                        return (
                          <li
                            key={item.id}
                            className="flex items-center gap-2 ps-3.5 pe-2 min-h-[52px]"
                          >
                            <button
                              type="button"
                              data-phone-group-item-id={item.id}
                              data-phone-group-item-action="open"
                              disabled={readOnly}
                              onClick={() => openGroupItemDrawer(item)}
                              className="flex-1 min-w-0 min-h-11 py-2 text-start rounded-[var(--radius-inner)] cursor-pointer disabled:cursor-default"
                            >
                              <span className="block text-[15px] leading-snug font-medium text-[var(--ink-primary)] break-words">
                                {item.name}
                              </span>
                              <span className="block text-xs font-medium text-[var(--walk-ink)] mt-0.5">
                                {t('packing.groupNobodyYet')}
                              </span>
                            </button>

                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={readOnly}
                              title={t('packing.groupClaimItem', {
                                name: item.name,
                              })}
                              onClick={() => onClaimGroupItem?.(item.id)}
                              className="min-h-11 px-3 shrink-0"
                            >
                              {t('packing.groupClaim')}
                            </Button>
                          </li>
                        );
                      }

                      return (
                        <li
                          key={item.id}
                          className="flex items-center gap-2 ps-3.5 pe-3 min-h-[52px]"
                        >
                          <button
                            type="button"
                            data-phone-group-item-id={item.id}
                            data-phone-group-item-action="open"
                            disabled={readOnly}
                            onClick={() => openGroupItemDrawer(item)}
                            className="flex-1 min-w-0 min-h-11 py-2 text-start rounded-[var(--radius-inner)] cursor-pointer disabled:cursor-default"
                          >
                            <span
                              className={cn(
                                'block text-[15px] leading-snug break-words',
                                item.isPacked
                                  ? 'font-normal line-through decoration-[var(--ink-faint)] text-[var(--ink-muted)]'
                                  : 'font-medium text-[var(--ink-primary)]'
                              )}
                            >
                              {item.name}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-xs font-normal text-[var(--ink-muted)] mt-0.5">
                              <span
                                aria-hidden="true"
                                className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-[10px] font-semibold shrink-0"
                              >
                                {getInitials(bringerName)}
                              </span>
                              <span className="truncate">{bringerName}</span>
                            </span>
                          </button>

                          {item.isPacked && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--route-ink)] shrink-0">
                              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{t('packing.packed')}</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
                    {t('packing.groupEmpty')}
                  </p>
                )}

                {onAddGroupItem && (
                  <GroupSectionAddItemForm
                    categoryId={category.id}
                    categoryName={category.name}
                    readOnly={readOnly}
                    onAdd={onAddGroupItem}
                  />
                )}
              </section>
              );
            })}

            {categoryRows.map(({ category, visible }) => {
              const total = category.items.length;
              const packed = category.items.reduce(
                (acc, item) => acc + (item.bagId !== null ? 1 : 0),
                0
              );
              const allPacked = total > 0 && packed === total;
              const catProgress = total > 0 ? packed / total : 0;

              return (
                <section
                  key={category.id}
                  aria-label={category.name}
                  className="atlas-card overflow-hidden"
                >
                  <div className="flex items-center gap-2 ps-3.5 pe-1.5 min-h-12">
                    <h3 className="flex-1 min-w-0 text-[15px] font-semibold text-[var(--ink-primary)] break-words py-2">
                      {category.name}
                    </h3>
                    <span
                      className={cn(
                        'font-numeric text-xs font-medium tabular-nums shrink-0',
                        allPacked ? 'text-[var(--route-ink)]' : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {t('packing.count', { packed, total })}
                    </span>
                    <IconButton
                      data-phone-category-menu={category.id}
                      aria-label={t('packing.categoryActions', {
                        category: category.name,
                      })}
                      disabled={readOnly}
                      onClick={() => openCategoryDrawer(category)}
                      className="h-11 w-11 shrink-0 text-[var(--ink-muted)]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </IconButton>
                  </div>

                  <div
                    className="h-[3px] w-full bg-[var(--surface-inset)] overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full w-full bg-[var(--route-primary)] origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
                      style={{ transform: `scaleX(${catProgress})` }}
                    />
                  </div>

                  {visible.length > 0 ? (
                    <ul className="m-0 p-0 list-none divide-y divide-[var(--border-subtle)]">
                      {visible.map((item) => {
                        const isPacked = item.bagId !== null;
                        const bagName = item.bagId
                          ? bagsById.get(item.bagId)
                          : undefined;

                        return (
                          <li key={item.id}>
                            <SwipeRow
                              packed={isPacked}
                              disabled={readOnly}
                              packLabel={t('packing.into', { bag: chosenBagName })}
                              unpackLabel={t('packing.takeOutShort')}
                              onCommit={(outcome) => {
                                if (outcome === 'pack') {
                                  handlePackItem(item, category.id, false);
                                } else {
                                  handleUnpackItem(item);
                                }
                              }}
                            >
                              <div className="flex items-center gap-1 ps-3.5 pe-1.5 min-h-[52px]">
                                <button
                                  type="button"
                                  data-phone-item-id={item.id}
                                  data-phone-item-action="open"
                                  disabled={readOnly}
                                  onClick={() => openItemDrawer(item)}
                                  className="flex-1 min-w-0 min-h-11 py-2 text-start rounded-[var(--radius-inner)] cursor-pointer disabled:cursor-default"
                                >
                                  <span
                                    className={cn(
                                      'block text-[15px] leading-snug break-words',
                                      isPacked
                                        ? 'font-normal line-through decoration-[var(--ink-faint)] text-[var(--ink-muted)]'
                                        : 'font-medium text-[var(--ink-primary)]'
                                    )}
                                  >
                                    {item.name}
                                  </span>
                                  {isPacked && showBagNames && bagName && (
                                    <span className="block text-xs font-normal text-[var(--ink-muted)] mt-0.5">
                                      {bagName}
                                    </span>
                                  )}
                                </button>

                                {isPacked ? (
                                  <IconButton
                                    data-phone-item-id={item.id}
                                    data-phone-item-action="unpack"
                                    aria-label={t('packing.takeOut', {
                                      name: item.name,
                                    })}
                                    title={t('packing.takeOut', { name: item.name })}
                                    disabled={readOnly}
                                    onClick={() => handleUnpackItem(item)}
                                    className="h-11 w-11 shrink-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                  >
                                    <Undo2 className="h-4 w-4" />
                                  </IconButton>
                                ) : (
                                  <IconButton
                                    data-phone-item-id={item.id}
                                    data-phone-item-action="pack"
                                    aria-label={t('packing.pack', {
                                      name: item.name,
                                      bag: chosenBagName,
                                    })}
                                    title={t('packing.pack', {
                                      name: item.name,
                                      bag: chosenBagName,
                                    })}
                                    disabled={readOnly}
                                    onClick={() => handlePackItem(item, category.id, true)}
                                    className="h-11 w-11 shrink-0 text-[var(--route-ink)] bg-[var(--route-primary-soft)]/70 hover:bg-[var(--route-primary-soft)]"
                                  >
                                    <Briefcase className="h-4 w-4" />
                                  </IconButton>
                                )}
                              </div>
                            </SwipeRow>
                          </li>
                        );
                      })}
                    </ul>
                  ) : allPacked ? (
                    <p className="px-3.5 py-2.5 text-xs font-semibold text-[var(--route-ink)] flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('packing.allPacked')}</span>
                    </p>
                  ) : null}

                  <SectionAddItemForm
                    categoryId={category.id}
                    categoryName={category.name}
                    readOnly={readOnly}
                    onAdd={(catId, name) =>
                      run({
                        type: 'putItem',
                        id: crypto.randomUUID(),
                        categoryId: catId,
                        name,
                      })
                    }
                  />
                </section>
              );
            })}

            {hiddenMatches > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-secondary)]">
                <span>{t('packing.hiddenMatches', { count: hiddenMatches })}</span>
                <button
                  type="button"
                  onClick={() => onShowPackedChange(true)}
                  className="font-semibold text-[var(--route-ink)] underline underline-offset-2 cursor-pointer hover:text-[var(--route-primary-hover)] min-h-11 inline-flex items-center"
                >
                  {t('packing.showPackedAction')}
                </button>
              </div>
            )}

            {!trimmedQuery &&
              (addingCategory ? (
                <AddCategoryInlineForm
                  allowShared={showGroupCard}
                  onCommit={handleCreateCategory}
                  onCancel={() => setAddingCategory(false)}
                />
              ) : (
                <button
                  type="button"
                  data-phone-add-category="true"
                  disabled={readOnly}
                  onClick={() => setAddingCategory(true)}
                  className="min-h-12 w-full px-4 rounded-[var(--radius-card)] border-[1.5px] border-dashed border-[var(--border-strong)] text-sm font-semibold text-[var(--ink-secondary)] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors hover:border-[var(--route-primary)] hover:text-[var(--route-ink)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span>{t('packing.addCategory')}</span>
                </button>
              ))}
          </>
        )}
      </div>

      <footer className="shrink-0 bg-[var(--surface)] border-t border-[var(--border-subtle)] px-4 py-2.5 flex items-center gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-numeric text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
              {t('packing.packedTotal', {
                packed: effectivePackedCount,
                total: effectiveTotalCount,
              })}
            </span>
            {list.bags.length > 1 && chosenBagName && (
              <span className="text-xs font-medium text-[var(--route-ink)] truncate">
                {t('packing.packingInto', { bag: chosenBagName })}
              </span>
            )}
          </div>
          <div
            className="h-1.5 w-full rounded-full bg-[var(--surface-inset)] overflow-hidden"
            aria-hidden="true"
          >
            <div
              className="h-full w-full bg-[var(--route-primary)] origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
              style={{ transform: `scaleX(${progressRatio})` }}
            />
          </div>
        </div>

        {list.bags.length <= 1 && (
          <Button
            data-phone-add-bag="true"
            size="sm"
            variant="secondary"
            disabled={readOnly}
            onClick={openAddBagDrawer}
            className="min-h-11 px-3 shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t('packing.addBag')}</span>
          </Button>
        )}
      </footer>

      <Drawer
        open={isDrawerOpen}
        onOpenChange={(open) => {
          if (!open) closeDrawer();
        }}
        onCloseAutoFocus={(e) => {
          if (drawerClosedByDeleteRef.current) {
            e.preventDefault();
            drawerClosedByDeleteRef.current = false;
            const pending = pendingFocusRef.current;
            if (pending) {
              // If the deleted target is already gone or its replacement is mounted, focus immediately
              resolveAndFocusPending(pending);
            }
          }
        }}
        title={drawerTitle}
        footer={
          <>
            <div>
              {drawer?.type === 'item' && drawerItem && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={readOnly}
                  onClick={() => {
                    const catEntry = categoryRows.find(
                      (entry) => entry.category.id === drawerItem.categoryId
                    );
                    const vis = catEntry?.visible ?? [];
                    const idx = vis.findIndex((i) => i.id === drawerItem.id);
                    const neighbor =
                      idx >= 0 ? (vis[idx + 1] ?? vis[idx - 1]) : undefined;
                    pendingFocusRef.current = {
                      kind: 'item',
                      removedItemId: drawerItem.id,
                      categoryId: drawerItem.categoryId,
                      targetItemId: neighbor?.id ?? null,
                      action: 'open',
                    };
                    drawerClosedByDeleteRef.current = true;
                    onDeleteItem(drawerItem.id);
                    closeDrawer();
                  }}
                  className="min-h-11"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('app.delete')}</span>
                </Button>
              )}
              {drawer?.type === 'groupItem' &&
                drawerGroupItem &&
                drawerGroupItem.canDelete && (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={readOnly}
                    onClick={() => {
                      const catEntry = effectiveGroupCategoryRows.find(
                        (entry) => entry.category.id === drawerGroupItem.categoryId
                      );
                      const vis = catEntry?.visible ?? [];
                      const idx = vis.findIndex(
                        (i) => i.id === drawerGroupItem.id
                      );
                      const neighbor =
                        idx >= 0 ? (vis[idx + 1] ?? vis[idx - 1]) : undefined;
                      pendingFocusRef.current = {
                        kind: 'groupItem',
                        removedItemId: drawerGroupItem.id,
                        categoryId: drawerGroupItem.categoryId,
                        targetItemId: neighbor?.id ?? null,
                      };
                      drawerClosedByDeleteRef.current = true;
                      onDeleteGroupItem?.(drawerGroupItem.id);
                      closeDrawer();
                    }}
                    className="min-h-11"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{t('app.delete')}</span>
                  </Button>
                )}
              {drawer?.type === 'groupCategory' &&
                drawerGroupCategory &&
                drawerGroupCategory.canDelete &&
                onDeleteGroupCategory && (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={readOnly}
                    onClick={() => {
                      const idx = effectiveGroupCategoryRows.findIndex(
                        (entry) => entry.category.id === drawerGroupCategory.id
                      );
                      const neighborGroup =
                        idx >= 0
                          ? (effectiveGroupCategoryRows[idx + 1] ??
                            effectiveGroupCategoryRows[idx - 1])
                          : undefined;
                      const firstPersonal = categoryRows[0];
                      pendingFocusRef.current = {
                        kind: 'groupCategory',
                        removedCategoryId: drawerGroupCategory.id,
                        targetSelector: neighborGroup
                          ? `[data-phone-group-category-menu="${neighborGroup.category.id}"]`
                          : firstPersonal
                            ? `[data-phone-category-menu="${firstPersonal.category.id}"]`
                            : null,
                      };
                      drawerClosedByDeleteRef.current = true;
                      onDeleteGroupCategory(drawerGroupCategory.id);
                      closeDrawer();
                    }}
                    className="min-h-11"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{t('app.delete')}</span>
                  </Button>
                )}
              {drawer?.type === 'category' && drawerCategory && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={readOnly}
                  onClick={() => {
                    const idx = categoryRows.findIndex(
                      (entry) => entry.category.id === drawerCategory.id
                    );
                    const neighbor =
                      idx >= 0
                        ? (categoryRows[idx + 1] ?? categoryRows[idx - 1])
                        : undefined;
                    pendingFocusRef.current = {
                      kind: 'category',
                      removedCategoryId: drawerCategory.id,
                      targetCategoryId: neighbor?.category.id ?? null,
                    };
                    drawerClosedByDeleteRef.current = true;
                    onDeleteCategory(drawerCategory.id);
                    closeDrawer();
                  }}
                  className="min-h-11"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('app.delete')}</span>
                </Button>
              )}
              {drawer?.type === 'bag' && drawerBag && list.bags.length > 1 && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={readOnly}
                  onClick={() => {
                    const remainingBags = list.bags.filter(
                      (b) => b.id !== drawerBag.id
                    );
                    const idx = list.bags.findIndex((b) => b.id === drawerBag.id);
                    const neighborBag =
                      remainingBags.length >= 2
                        ? (list.bags[idx + 1] ?? list.bags[idx - 1])
                        : undefined;
                    pendingFocusRef.current = {
                      kind: 'bag',
                      removedBagId: drawerBag.id,
                      targetBagId: neighborBag?.id ?? null,
                    };
                    drawerClosedByDeleteRef.current = true;
                    onDeleteBag(drawerBag.id);
                    closeDrawer();
                  }}
                  className="min-h-11"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('packing.remove')}</span>
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={closeDrawer}
                className="min-h-11"
              >
                {t('app.cancel')}
              </Button>
              <Button
                type="submit"
                form={drawerFormId}
                variant="primary"
                disabled={
                  readOnly ||
                  drawerNameLocked ||
                  !cleanPackingName(drawerDraft)
                }
                className="min-h-11"
              >
                {drawerPrimaryLabel}
              </Button>
            </div>
          </>
        }
      >
        <form
          id={drawerFormId}
          onSubmit={handleDrawerSubmit}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <FieldLabel htmlFor={drawerInputId}>{drawerFieldLabel}</FieldLabel>
            <Input
              ref={drawerInputRef}
              id={drawerInputId}
              value={drawerDraft}
              onChange={(e) => setDrawerDraft(e.target.value)}
              placeholder={drawerPlaceholder}
              maxLength={80}
              disabled={readOnly || drawerNameLocked}
              className="h-11"
            />
          </div>

          {drawer?.type === 'groupItem' &&
            drawerGroupItem &&
            drawerGroupItem.isBroughtByMe && (
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={readOnly}
                  onClick={() => {
                    onHandBackGroupItem?.(drawerGroupItem.id);
                    closeDrawer();
                  }}
                  className="w-full min-h-11 justify-start"
                >
                  <Undo2 className="h-4 w-4 text-[var(--ink-secondary)]" />
                  <span>{t('packing.groupHandBack')}</span>
                </Button>
              </div>
            )}

          {drawer?.type === 'groupCategory' &&
            drawerGroupCategory &&
            drawerGroupCategory.canDelete &&
            onUnshareGroupCategory && (
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={
                    readOnly ||
                    Boolean(sharingCategoryIds?.has(drawerGroupCategory.id))
                  }
                  onClick={() => {
                    onUnshareGroupCategory(drawerGroupCategory.id);
                    closeDrawer();
                  }}
                  className="w-full min-h-11 justify-start"
                >
                  <User className="h-4 w-4 text-[var(--ink-secondary)]" />
                  <span>{t('packing.makePersonal')}</span>
                </Button>
              </div>
            )}

          {drawer?.type === 'category' &&
            drawerCategory &&
            ((drawerUnpackedCount > 0 && chosenBagId && chosenBagName) ||
              (showGroupCard && !readOnly && onShareCategory)) && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                {drawerUnpackedCount > 0 && chosenBagId && chosenBagName && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={readOnly}
                    onClick={() => {
                      onPackCategory(drawerCategory.id, chosenBagId);
                      closeDrawer();
                    }}
                    className="w-full min-h-11 justify-start"
                  >
                    <Briefcase className="h-4 w-4 text-[var(--route-ink)]" />
                    <span>{t('packing.packAll', { bag: chosenBagName })}</span>
                  </Button>
                )}
                {showGroupCard && !readOnly && onShareCategory && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={
                      readOnly ||
                      Boolean(sharingCategoryIds?.has(drawerCategory.id))
                    }
                    onClick={() => {
                      onShareCategory(drawerCategory.id);
                      closeDrawer();
                    }}
                    className="w-full min-h-11 justify-start"
                  >
                    <Users className="h-4 w-4 text-[var(--route-ink)]" />
                    <span>{t('packing.shareWithGroup')}</span>
                  </Button>
                )}
              </div>
            )}
        </form>
      </Drawer>
    </div>
  );
}
