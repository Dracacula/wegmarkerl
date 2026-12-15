import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import {
  Briefcase,
  Check,
  ChevronDown,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  User,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  GroupPackingCategoryDto,
  GroupPackingItemDto,
} from '@/lib/types';
import { getInitials } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Input,
} from '@/components/ui';
import {
  rankGroupPreviewItems,
  visibleGroupItems,
} from './groupPackingModel';
import { cleanPackingName } from './packingModel';

export interface GroupPackingCardProps {
  category: GroupPackingCategoryDto;
  visible?: GroupPackingItemDto[];
  query?: string;
  isOpen: boolean;
  chosenBagName: string;
  bagsById: Map<string, string>;
  showBagNames: boolean;
  readOnly: boolean;
  sharingCategoryIds?: ReadonlySet<string>;
  onToggleOpen: () => void;
  onRenameCategory?: (categoryId: string, name: string) => void;
  onUnshareCategory?: (categoryId: string) => void;
  onDeleteCategory?: (categoryId: string) => void;
  onAddItem: (categoryId: string, name: string) => void;
  onRenameItem: (id: string, name: string) => void;
  onClaimItem: (id: string) => void;
  onHandBackItem: (id: string) => void;
  onPackItem: (id: string) => void;
  onUnpackItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

const PREVIEW_LIMIT = 3;

function GroupPreviewItemLine({
  item,
  readOnly,
}: {
  item: GroupPackingItemDto;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const canDrag = item.isBroughtByMe && !item.isPacked && !readOnly;

  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `group-preview:${item.id}`,
    disabled: !canDrag,
    data: {
      type: 'groupItem',
      itemId: item.id,
      name: item.name,
    },
  });

  const bringerName = item.broughtByDisplayName ?? '';
  let statusText: string;
  let statusClass: string;

  if (item.broughtByUserId === null) {
    statusText = t('packing.groupNobodyYet');
    statusClass = 'text-[var(--walk-ink)] font-medium';
  } else if (item.isBroughtByMe) {
    statusText = item.isPacked
      ? t('packing.groupYouPacked')
      : t('packing.groupYou');
    statusClass = item.isPacked
      ? 'text-[var(--route-ink)] font-medium'
      : 'text-[var(--ink-muted)]';
  } else {
    statusText = item.isPacked
      ? t('packing.groupMemberPacked', { name: bringerName })
      : bringerName;
    statusClass = item.isPacked
      ? 'text-[var(--route-ink)] font-medium'
      : 'text-[var(--ink-muted)]';
  }

  return (
    <li
      ref={setNodeRef}
      {...(canDrag ? listeners : {})}
      className={cn(
        'flex items-center gap-1.5 min-h-[28px] px-2 py-1 rounded-[var(--radius-inner)] text-sm leading-snug transition-[background-color,opacity] duration-150 motion-reduce:transition-none',
        canDrag && 'cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]',
        item.isPacked
          ? 'text-[var(--ink-muted)]'
          : 'text-[var(--ink-secondary)]',
        isDragging && 'opacity-40'
      )}
    >
      <GripVertical
        aria-hidden="true"
        className={cn(
          'h-3 w-3 shrink-0 text-[var(--ink-faint)]',
          !canDrag && 'invisible'
        )}
      />
      <span
        className={cn(
          'truncate flex-1 min-w-0',
          item.isPacked && 'line-through decoration-[var(--ink-faint)]'
        )}
      >
        {item.name}
      </span>
      <span className={cn('text-xs shrink-0 truncate max-w-[46%]', statusClass)}>
        {statusText}
      </span>
    </li>
  );
}

interface GroupPackingRowProps {
  item: GroupPackingItemDto;
  chosenBagName: string;
  bagName?: string;
  showBagNames: boolean;
  readOnly: boolean;
  onRename: (id: string, name: string) => void;
  onClaim: (id: string) => void;
  onHandBack: (id: string) => void;
  onPack: (id: string) => void;
  onUnpack: (id: string) => void;
  onDelete: (id: string) => void;
}

function GroupPackingRow({
  item,
  chosenBagName,
  bagName,
  showBagNames,
  readOnly,
  onRename,
  onClaim,
  onHandBack,
  onPack,
  onUnpack,
  onDelete,
}: GroupPackingRowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const renameButtonRef = useRef<HTMLButtonElement>(null);
  const settledRef = useRef(false);

  const canDrag = item.isBroughtByMe && !item.isPacked && !readOnly && !editing;

  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `group-row:${item.id}`,
    disabled: !canDrag,
    data: {
      type: 'groupItem',
      itemId: item.id,
      name: item.name,
    },
  });

  useEffect(() => {
    if (!editing) {
      setDraft(item.name);
    }
  }, [editing, item.name]);

  useEffect(() => {
    if (readOnly && editing) {
      settledRef.current = true;
      setDraft(item.name);
      setEditing(false);
    }
  }, [editing, item.name, readOnly]);

  useEffect(() => {
    if (editing) {
      settledRef.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const restoreFocusToRenameButton = () => {
    requestAnimationFrame(() => {
      renameButtonRef.current?.focus();
    });
  };

  const commitRename = (restoreFocus = false) => {
    if (settledRef.current) return;
    settledRef.current = true;
    const cleaned = cleanPackingName(draft);
    setEditing(false);
    if (cleaned && cleaned !== item.name) {
      onRename(item.id, cleaned);
    } else {
      setDraft(item.name);
    }
    if (restoreFocus) {
      restoreFocusToRenameButton();
    }
  };

  const cancelRename = (restoreFocus = false) => {
    if (settledRef.current) return;
    settledRef.current = true;
    setDraft(item.name);
    setEditing(false);
    if (restoreFocus) {
      restoreFocusToRenameButton();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRename(true);
    }
  };

  const isUnclaimed = item.broughtByUserId === null;
  const isBroughtByOther = item.broughtByUserId !== null && !item.isBroughtByMe;
  const bringerName = item.broughtByDisplayName ?? '';

  return (
    <div
      ref={setNodeRef}
      {...(canDrag ? listeners : {})}
      data-group-item-row={item.id}
      className={cn(
        'group flex flex-wrap sm:flex-nowrap items-center gap-2 min-h-11 ps-1.5 pe-1 py-1 rounded-[var(--radius-control)] transition-[background-color,opacity] duration-150 motion-reduce:transition-none',
        canDrag && 'cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]',
        item.isPacked && 'text-[var(--ink-muted)]',
        isDragging && 'opacity-40'
      )}
    >
      <GripVertical
        aria-hidden="true"
        className={cn(
          'h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]',
          !canDrag && 'invisible'
        )}
      />

      <div className="flex-1 min-w-[140px]">
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={draft}
            aria-label={t('packing.itemName')}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => commitRename(false)}
            className="w-full h-8 px-2 rounded-[var(--radius-inner)] bg-[var(--surface-inset)] border border-[var(--border-input)] text-sm font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
          />
        ) : (
          <button
            ref={renameButtonRef}
            type="button"
            data-group-item-id={item.id}
            data-group-item-action="rename"
            disabled={readOnly}
            // Renaming follows the delete rule (creator, bringer, or Editor/Owner). The
            // button stays focusable so focus restoration after deletes keeps working.
            aria-disabled={!item.canDelete || undefined}
            onClick={() => {
              if (!readOnly && item.canDelete) setEditing(true);
            }}
            className={cn(
              'w-full text-start py-1.5 px-1 rounded-[var(--radius-inner)] text-sm leading-snug break-words cursor-pointer disabled:cursor-default aria-disabled:cursor-default',
              item.isPacked
                ? 'font-normal text-[var(--ink-muted)]'
                : 'font-medium text-[var(--ink-primary)]'
            )}
          >
            <span
              className={cn(
                'block',
                item.isPacked && 'line-through decoration-[var(--ink-faint)]'
              )}
            >
              {item.name}
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
        {isUnclaimed && (
          <>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--walk-accent-soft)] text-[var(--warning-ink)] text-xs font-medium whitespace-nowrap">
              {t('packing.groupNobodyYet')}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={readOnly}
              title={t('packing.groupClaimItem', { name: item.name })}
              onClick={() => onClaim(item.id)}
              className="h-8 px-2.5 text-xs"
            >
              {t('packing.groupClaim')}
            </Button>
          </>
        )}

        {item.isBroughtByMe && (
          <>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-xs font-semibold whitespace-nowrap">
              {t('packing.groupYou')}
            </span>
            {item.isPacked && showBagNames && bagName && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--surface)]/80 border border-[var(--border-subtle)] text-[var(--ink-secondary)] text-xs font-medium max-w-[140px] truncate">
                {bagName}
              </span>
            )}
            {item.isPacked ? (
              <IconButton
                data-group-item-id={item.id}
                data-group-item-action="unpack"
                aria-label={t('packing.takeOut', { name: item.name })}
                title={t('packing.takeOut', { name: item.name })}
                disabled={readOnly}
                onClick={() => onUnpack(item.id)}
                className="h-8 w-8 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </IconButton>
            ) : (
              <IconButton
                data-group-item-id={item.id}
                data-group-item-action="pack"
                aria-label={t('packing.pack', {
                  name: item.name,
                  bag: chosenBagName,
                })}
                title={t('packing.pack', {
                  name: item.name,
                  bag: chosenBagName,
                })}
                disabled={readOnly}
                onClick={() => onPack(item.id)}
                className="h-8 w-8 text-[var(--route-ink)] hover:bg-[var(--route-primary-soft)]"
              >
                <Briefcase className="h-3.5 w-3.5" />
              </IconButton>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={readOnly}
              title={t('packing.groupHandBackItem', { name: item.name })}
              onClick={() => onHandBack(item.id)}
              className="h-8 px-2 text-xs text-[var(--ink-secondary)]"
            >
              {t('packing.groupHandBack')}
            </Button>
          </>
        )}

        {isBroughtByOther && (
          <>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--surface)]/80 border border-[var(--border-subtle)] text-xs font-medium text-[var(--ink-secondary)] max-w-[180px]">
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-[10px] font-semibold shrink-0"
              >
                {getInitials(bringerName)}
              </span>
              <span className="truncate">{bringerName}</span>
            </span>
            {item.isPacked && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--route-ink)] whitespace-nowrap px-1">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('packing.packed')}</span>
              </span>
            )}
          </>
        )}

        {item.canDelete && !readOnly && (
          <IconButton
            data-group-item-id={item.id}
            data-group-item-action="delete"
            aria-label={t('packing.deleteItem', { name: item.name })}
            title={t('packing.deleteItem', { name: item.name })}
            onClick={() => onDelete(item.id)}
            className="h-8 w-8 text-[var(--ink-muted)] hover:text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

export function GroupPackingCard({
  category,
  visible: visibleProp,
  query = '',
  isOpen,
  chosenBagName,
  bagsById,
  showBagNames,
  readOnly,
  sharingCategoryIds,
  onToggleOpen,
  onRenameCategory,
  onUnshareCategory,
  onDeleteCategory,
  onAddItem,
  onRenameItem,
  onClaimItem,
  onHandBackItem,
  onPackItem,
  onUnpackItem,
  onDeleteItem,
}: GroupPackingCardProps) {
  const { t } = useTranslation();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(category.name);
  const [newItemName, setNewItemName] = useState('');
  const cardRef = useRef<HTMLElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const titleSettledRef = useRef(false);
  const focusRenameAfterMenuRef = useRef(false);
  const deletingCategoryAfterMenuRef = useRef(false);
  const pendingDeleteFocusRef = useRef<{
    removedItemId: string;
    targetItemId: string | null;
  } | null>(null);

  const bodyId = useId();

  useEffect(() => {
    if (!editingTitle) {
      setTitleDraft(category.name);
    }
  }, [category.name, editingTitle]);

  useEffect(() => {
    if (readOnly && editingTitle) {
      titleSettledRef.current = true;
      setTitleDraft(category.name);
      setEditingTitle(false);
    }
  }, [category.name, editingTitle, readOnly]);

  useEffect(() => {
    if (editingTitle) {
      titleSettledRef.current = false;
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  const commitTitle = () => {
    if (titleSettledRef.current) return;
    titleSettledRef.current = true;
    const cleaned = cleanPackingName(titleDraft);
    setEditingTitle(false);
    if (cleaned && cleaned !== category.name) {
      onRenameCategory?.(category.id, cleaned);
    } else {
      setTitleDraft(category.name);
    }
  };

  const cancelTitle = () => {
    if (titleSettledRef.current) return;
    titleSettledRef.current = true;
    setTitleDraft(category.name);
    setEditingTitle(false);
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitTitle();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelTitle();
    }
  };

  const visible = useMemo(
    () => visibleProp ?? visibleGroupItems(category.items, query),
    [category.items, query, visibleProp]
  );

  const hasQuery = query.trim().length > 0;
  const totalCount = category.items.length;
  const unclaimedCount = category.unclaimedCount;
  const coveredRatio =
    totalCount > 0 ? Math.max(0, totalCount - unclaimedCount) / totalCount : 0;

  const rankedPreview = useMemo(() => rankGroupPreviewItems(visible), [visible]);
  const previewItems = hasQuery
    ? rankedPreview
    : rankedPreview.slice(0, PREVIEW_LIMIT);
  const remainingCount = hasQuery
    ? 0
    : Math.max(0, rankedPreview.length - PREVIEW_LIMIT);

  useEffect(() => {
    const pending = pendingDeleteFocusRef.current;
    if (!pending) return;
    if (visible.some((item) => item.id === pending.removedItemId)) return;

    pendingDeleteFocusRef.current = null;
    const container = cardRef.current;
    if (!container) return;

    const target =
      (pending.targetItemId
        ? container.querySelector<HTMLElement>(
            `[data-group-item-id="${pending.targetItemId}"][data-group-item-action="delete"]`
          ) ??
          container.querySelector<HTMLElement>(
            `[data-group-item-id="${pending.targetItemId}"][data-group-item-action="rename"]`
          )
        : null) ??
      container.querySelector<HTMLElement>(
        `[data-group-add-input="${category.id}"]`
      ) ??
      container.querySelector<HTMLElement>(
        `[data-group-card-header="${category.id}"]`
      );
    target?.focus();
  }, [category.id, visible]);

  const handleRowDelete = (itemId: string) => {
    const idx = visible.findIndex((i) => i.id === itemId);
    const neighbor = idx >= 0 ? (visible[idx + 1] ?? visible[idx - 1]) : undefined;
    pendingDeleteFocusRef.current = {
      removedItemId: itemId,
      targetItemId: neighbor?.id ?? null,
    };
    onDeleteItem(itemId);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleaned = cleanPackingName(newItemName);
    if (!cleaned) return;
    onAddItem(category.id, cleaned);
    setNewItemName('');
  };

  // Renaming follows the same rule as deleting: creator or Editor/Owner.
  const canRenameCategory = Boolean(onRenameCategory) && category.canDelete;
  const showMenu = Boolean(
    canRenameCategory ||
      (category.canDelete && (onUnshareCategory || onDeleteCategory))
  );

  return (
    <section
      ref={cardRef}
      data-group-packing-card={category.id}
      aria-label={category.name}
      className={cn(
        'bg-[var(--packing-group-bg)] border border-[var(--packing-group-border)] rounded-[var(--radius-card)] shadow-[var(--elevation-card)] overflow-hidden transition-[transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
        isOpen && 'col-span-full'
      )}
    >
      <div className="flex items-center gap-1 min-h-12 ps-1.5 pe-1.5">
        {editingTitle ? (
          <div className="flex-1 min-w-0 py-1.5 ps-1.5 flex items-center gap-2">
            <Users
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--route-ink)]"
            />
            <input
              ref={titleInputRef}
              type="text"
              value={titleDraft}
              aria-label={t('packing.categoryName')}
              maxLength={80}
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={handleTitleKeyDown}
              onBlur={commitTitle}
              className="w-full h-8 px-2 rounded-[var(--radius-inner)] bg-[var(--surface-inset)] border border-[var(--border-input)] text-[15px] font-semibold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>
        ) : (
          <button
            type="button"
            data-group-card-header={category.id}
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={onToggleOpen}
            className="flex-1 min-w-0 flex items-center gap-1.5 min-h-10 px-2 py-1.5 rounded-[var(--radius-control)] text-start cursor-pointer atlas-interactive transition-colors"
          >
            <Users
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--route-ink)]"
            />
            <span className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
              <span className="text-[15px] font-semibold text-[var(--ink-primary)] break-words">
                {category.name}
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-pill)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-[11px] font-semibold leading-none shrink-0">
                {t('packing.sharedBadge')}
              </span>
            </span>
            {unclaimedCount > 0 ? (
              <span className="font-numeric text-xs font-semibold tabular-nums shrink-0 text-[var(--walk-ink)]">
                {t('packing.groupOpenCount', { count: unclaimedCount })}
              </span>
            ) : totalCount > 0 ? (
              <span className="text-xs font-medium shrink-0 text-[var(--route-ink)]">
                {t('packing.groupAllCovered')}
              </span>
            ) : (
              <span className="font-numeric text-xs font-medium tabular-nums shrink-0 text-[var(--ink-muted)]">
                0
              </span>
            )}
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'h-4 w-4 text-[var(--ink-muted)] shrink-0 transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
                isOpen && 'rotate-180'
              )}
            />
          </button>
        )}

        {showMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                aria-label={t('packing.categoryActions', {
                  category: category.name,
                })}
                disabled={readOnly}
                className="h-8 w-8 shrink-0 text-[var(--ink-muted)]"
              >
                <MoreHorizontal className="h-4 w-4" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(e) => {
                if (focusRenameAfterMenuRef.current) {
                  e.preventDefault();
                  focusRenameAfterMenuRef.current = false;
                  setEditingTitle(true);
                } else if (deletingCategoryAfterMenuRef.current) {
                  e.preventDefault();
                  deletingCategoryAfterMenuRef.current = false;
                }
              }}
            >
              {canRenameCategory && (
                <DropdownMenuItem
                  onSelect={() => {
                    focusRenameAfterMenuRef.current = true;
                  }}
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('packing.rename')}</span>
                </DropdownMenuItem>
              )}
              {category.canDelete && onUnshareCategory && (
                <DropdownMenuItem
                  disabled={Boolean(sharingCategoryIds?.has(category.id))}
                  onSelect={() => onUnshareCategory(category.id)}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('packing.makePersonal')}</span>
                </DropdownMenuItem>
              )}
              {category.canDelete && onDeleteCategory && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    tone="danger"
                    onSelect={() => {
                      deletingCategoryAfterMenuRef.current = true;
                      onDeleteCategory(category.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('packing.deleteCategory')}</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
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

      {isOpen ? (
        <div id={bodyId} className="px-2.5 py-2.5 space-y-2.5">
          <p className="px-2 text-xs text-[var(--ink-muted)] leading-relaxed">
            {t('packing.groupSubtitle')}
          </p>

          {visible.length > 0 ? (
            <div className="divide-y divide-[var(--packing-group-border)]/45">
              {visible.map((item) => (
                <GroupPackingRow
                  key={item.id}
                  item={item}
                  chosenBagName={chosenBagName}
                  bagName={item.bagId ? bagsById.get(item.bagId) : undefined}
                  showBagNames={showBagNames}
                  readOnly={readOnly}
                  onRename={onRenameItem}
                  onClaim={onClaimItem}
                  onHandBack={onHandBackItem}
                  onPack={onPackItem}
                  onUnpack={onUnpackItem}
                  onDelete={handleRowDelete}
                />
              ))}
            </div>
          ) : (
            <p className="px-2 py-1 text-xs text-[var(--ink-muted)]">
              {t('packing.groupEmpty')}
            </p>
          )}

          <form
            onSubmit={handleAddSubmit}
            className="flex items-center gap-2 px-1 pt-0.5"
          >
            <Input
              data-group-add-input={category.id}
              inputSize="sm"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder={t('packing.addTo', { category: category.name })}
              aria-label={t('packing.addTo', { category: category.name })}
              maxLength={80}
              disabled={readOnly}
              className="max-w-xs"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={readOnly || !cleanPackingName(newItemName)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('app.add')}</span>
            </Button>
          </form>
        </div>
      ) : (
        <ul id={bodyId} className="m-0 px-2.5 py-2 list-none space-y-0.5">
          {previewItems.map((item) => (
            <GroupPreviewItemLine
              key={item.id}
              item={item}
              readOnly={readOnly}
            />
          ))}
          {remainingCount > 0 && (
            <li className="px-2 py-0.5 text-xs text-[var(--ink-muted)]">
              {t('packing.more', { count: remainingCount })}
            </li>
          )}
          {previewItems.length === 0 && (
            <li className="px-2 py-1 text-xs text-[var(--ink-muted)]">
              {t('packing.groupEmpty')}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export function GroupPackingErrorCard({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <section
      data-group-packing-card="error"
      aria-label={t('packing.groupTitle')}
      className="bg-[var(--packing-group-bg)] border border-[var(--packing-group-border)] rounded-[var(--radius-card)] shadow-[var(--elevation-card)] px-3.5 py-3 flex items-center justify-between gap-3"
    >
      <div className="min-w-0 flex items-center gap-2">
        <Users
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-[var(--route-ink)]"
        />
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-[var(--ink-primary)] truncate">
            {t('packing.groupTitle')}
          </h3>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            {t('packing.groupLoadFailed')}
          </p>
        </div>
      </div>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        {t('app.retry')}
      </Button>
    </section>
  );
}
