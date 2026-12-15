import React, { useEffect, useRef, useState } from 'react';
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
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PackingCategoryDto, PackingItemDto } from '@/lib/types';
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
import { cleanPackingName } from './packingModel';
import { PackingRow } from './PackingRow';

export interface PackingCardProps {
  category: PackingCategoryDto;
  visible: PackingItemDto[];
  isOpen: boolean;
  showPacked?: boolean;
  chosenBagName: string;
  bagsById: Map<string, string>;
  showBagNames: boolean;
  readOnly: boolean;
  canShare?: boolean;
  sharingCategoryIds?: ReadonlySet<string>;
  onToggleOpen: () => void;
  onRenameCategory: (id: string, name: string) => void;
  onPackCategory: (id: string) => void;
  onShareCategory?: (id: string) => void;
  onDeleteCategory: (id: string) => void;
  onAddItem: (categoryId: string, name: string) => void;
  onRenameItem: (id: string, name: string) => void;
  onPackItem: (id: string) => void;
  onUnpackItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

const PREVIEW_LIMIT = 3;

function PreviewItemLine({
  item,
  readOnly,
}: {
  item: PackingItemDto;
  readOnly: boolean;
}) {
  const isPacked = item.bagId !== null;
  const canDrag = !readOnly && !isPacked;
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `preview:${item.id}`,
    disabled: !canDrag,
    data: {
      type: 'item',
      itemId: item.id,
      name: item.name,
    },
  });

  return (
    <li
      ref={setNodeRef}
      {...(canDrag ? listeners : {})}
      className={cn(
        'flex items-center gap-1.5 min-h-[28px] px-2 py-1 rounded-[var(--radius-inner)] text-sm leading-snug transition-[background-color,opacity] duration-150',
        canDrag && 'cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]',
        isPacked
          ? 'line-through decoration-[var(--ink-faint)] text-[var(--ink-muted)]'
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
      <span className="truncate flex-1 min-w-0">{item.name}</span>
    </li>
  );
}

export function PackingCard({
  category,
  visible,
  isOpen,
  showPacked = false,
  chosenBagName,
  bagsById,
  showBagNames,
  readOnly,
  canShare = false,
  sharingCategoryIds,
  onToggleOpen,
  onRenameCategory,
  onPackCategory,
  onShareCategory,
  onDeleteCategory,
  onAddItem,
  onRenameItem,
  onPackItem,
  onUnpackItem,
  onDeleteItem,
}: PackingCardProps) {
  const { t } = useTranslation();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(category.name);
  const [newItemName, setNewItemName] = useState('');
  const cardRef = useRef<HTMLElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const titleSettledRef = useRef(false);
  const focusRenameAfterMenuRef = useRef(false);
  const deletingCategoryAfterMenuRef = useRef(false);
  const pendingRowFocusRef = useRef<{
    removedItemId: string;
    targetItemId: string | null;
    action: 'pack' | 'delete';
  } | null>(null);

  const bodyId = `packing-cat-${category.id}`;

  const total = category.items.length;
  const packed = category.items.reduce((acc, item) => acc + (item.bagId !== null ? 1 : 0), 0);
  const unpackedCount = total - packed;
  const allPacked = total > 0 && packed === total;
  const progressRatio = total > 0 ? packed / total : 0;

  const canDragCard = !readOnly && !editingTitle && unpackedCount > 0;
  const {
    listeners: cardDragListeners,
    setNodeRef: setCardDragRef,
    isDragging: isCardDragging,
  } = useDraggable({
    id: `cat:${category.id}`,
    disabled: !canDragCard,
    data: {
      type: 'category',
      categoryId: category.id,
      name: category.name,
    },
  });

  useEffect(() => {
    if (!editingTitle) {
      setTitleDraft(category.name);
    }
  }, [category.name, editingTitle]);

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
      onRenameCategory(category.id, cleaned);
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

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleaned = cleanPackingName(newItemName);
    if (!cleaned) return;
    onAddItem(category.id, cleaned);
    setNewItemName('');
  };

  useEffect(() => {
    const pending = pendingRowFocusRef.current;
    if (!pending) return;
    if (visible.some((item) => item.id === pending.removedItemId)) return;

    pendingRowFocusRef.current = null;
    const container = cardRef.current;
    if (!container) return;

    const target =
      (pending.targetItemId
        ? container.querySelector<HTMLElement>(
            `[data-item-id="${pending.targetItemId}"][data-item-action="${pending.action}"]`
          )
        : null) ??
      container.querySelector<HTMLElement>(
        `[data-category-add-input="${category.id}"]`
      ) ??
      container.querySelector<HTMLElement>(
        `[data-category-header="${category.id}"]`
      );
    target?.focus();
  }, [category.id, visible]);

  const scheduleRowFocus = (itemId: string, action: 'pack' | 'delete') => {
    const idx = visible.findIndex((i) => i.id === itemId);
    const neighbor = idx >= 0 ? (visible[idx + 1] ?? visible[idx - 1]) : undefined;
    pendingRowFocusRef.current = {
      removedItemId: itemId,
      targetItemId: neighbor?.id ?? null,
      action,
    };
  };

  const handleRowPack = (itemId: string) => {
    if (!showPacked) {
      scheduleRowFocus(itemId, 'pack');
    }
    onPackItem(itemId);
  };

  const handleRowDelete = (itemId: string) => {
    scheduleRowFocus(itemId, 'delete');
    onDeleteItem(itemId);
  };

  const previewItems = visible.slice(0, PREVIEW_LIMIT);
  const remainingCount = Math.max(0, visible.length - PREVIEW_LIMIT);

  return (
    <section
      ref={cardRef}
      data-category-card={category.id}
      aria-label={category.name}
      className={cn(
        'atlas-card overflow-hidden transition-[transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
        isOpen && 'col-span-full',
        isCardDragging && 'opacity-50'
      )}
    >
      <div
        ref={setCardDragRef}
        {...(canDragCard ? cardDragListeners : {})}
        className={cn(
          'flex items-center gap-1 min-h-12 ps-1.5 pe-1.5',
          canDragCard && 'cursor-grab active:cursor-grabbing'
        )}
      >
        {editingTitle ? (
          <div className="flex-1 min-w-0 py-1.5 ps-1.5">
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
            data-category-header={category.id}
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={onToggleOpen}
            className="flex-1 min-w-0 flex items-center gap-1.5 min-h-10 px-1.5 py-1.5 rounded-[var(--radius-control)] text-start cursor-pointer atlas-interactive transition-colors"
          >
            {canDragCard && (
              <GripVertical
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]"
              />
            )}
            <span className="flex-1 min-w-0 text-[15px] font-semibold text-[var(--ink-primary)] break-words">
              {category.name}
            </span>
            <span
              className={cn(
                'font-numeric text-xs font-medium tabular-nums shrink-0',
                allPacked ? 'text-[var(--route-ink)]' : 'text-[var(--ink-muted)]'
              )}
            >
              {t('packing.count', { packed, total })}
            </span>
            <ChevronDown
              className={cn(
                'h-4 w-4 text-[var(--ink-muted)] shrink-0 transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
                isOpen && 'rotate-180'
              )}
            />
          </button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              aria-label={t('packing.categoryActions', { category: category.name })}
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
            {unpackedCount > 0 && chosenBagName && (
              <DropdownMenuItem
                tone="primary"
                onSelect={() => onPackCategory(category.id)}
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                <span>{t('packing.packAll', { bag: chosenBagName })}</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => {
                focusRenameAfterMenuRef.current = true;
              }}
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              <span>{t('packing.rename')}</span>
            </DropdownMenuItem>
            {canShare && onShareCategory && (
              <DropdownMenuItem
                disabled={Boolean(sharingCategoryIds?.has(category.id))}
                onSelect={() => onShareCategory(category.id)}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>{t('packing.shareWithGroup')}</span>
              </DropdownMenuItem>
            )}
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
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="h-[3px] w-full bg-[var(--surface-inset)] overflow-hidden" aria-hidden="true">
        <div
          className="h-full w-full bg-[var(--route-primary)] origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {isOpen ? (
        <div id={bodyId} className="px-2.5 py-2.5 space-y-2.5">
          {visible.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-0.5">
              {visible.map((item) => (
                <PackingRow
                  key={item.id}
                  item={item}
                  chosenBagName={chosenBagName}
                  bagName={item.bagId ? bagsById.get(item.bagId) : undefined}
                  showBagName={showBagNames}
                  readOnly={readOnly}
                  onRename={onRenameItem}
                  onPack={handleRowPack}
                  onUnpack={onUnpackItem}
                  onDelete={handleRowDelete}
                />
              ))}
            </div>
          ) : allPacked ? (
            <p className="px-2 py-1 text-xs font-semibold text-[var(--route-ink)] flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{t('packing.allPacked')}</span>
            </p>
          ) : null}

          <form onSubmit={handleAddSubmit} className="flex items-center gap-2 px-1 pt-0.5">
            <Input
              data-category-add-input={category.id}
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
            <PreviewItemLine key={item.id} item={item} readOnly={readOnly} />
          ))}
          {remainingCount > 0 && (
            <li className="px-2 py-0.5 text-xs text-[var(--ink-muted)]">
              {t('packing.more', { count: remainingCount })}
            </li>
          )}
          {visible.length === 0 && allPacked && (
            <li className="px-2 py-1 text-xs font-semibold text-[var(--route-ink)] flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{t('packing.allPacked')}</span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
