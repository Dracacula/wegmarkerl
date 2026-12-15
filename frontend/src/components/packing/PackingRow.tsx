import React, { useEffect, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Briefcase, GripVertical, Trash2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PackingItemDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { IconButton } from '@/components/ui';
import { cleanPackingName } from './packingModel';

export interface PackingRowProps {
  item: PackingItemDto;
  chosenBagName: string;
  bagName?: string;
  showBagName?: boolean;
  readOnly: boolean;
  onRename: (id: string, name: string) => void;
  onPack: (id: string) => void;
  onUnpack: (id: string) => void;
  onDelete: (id: string) => void;
}

export function PackingRow({
  item,
  chosenBagName,
  bagName,
  showBagName = false,
  readOnly,
  onRename,
  onPack,
  onUnpack,
  onDelete,
}: PackingRowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const settledRef = useRef(false);

  const isPacked = item.bagId !== null;
  const canDrag = !readOnly && !isPacked && !editing;

  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `item:${item.id}`,
    disabled: !canDrag,
    data: {
      type: 'item',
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
    if (editing) {
      settledRef.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commitRename = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    const cleaned = cleanPackingName(draft);
    setEditing(false);
    if (cleaned && cleaned !== item.name) {
      onRename(item.id, cleaned);
    } else {
      setDraft(item.name);
    }
  };

  const cancelRename = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    setDraft(item.name);
    setEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRename();
    }
  };

  return (
    <div
      ref={setNodeRef}
      {...(canDrag ? listeners : {})}
      className={cn(
        'group flex items-center gap-1 min-h-10 ps-1.5 pe-1 py-0.5 rounded-[var(--radius-control)] transition-[background-color,opacity] duration-150',
        canDrag && 'cursor-grab active:cursor-grabbing hover:bg-[var(--surface-hover)]',
        isPacked && 'text-[var(--ink-muted)]',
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

      <div className="flex-1 min-w-0">
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={draft}
            aria-label={t('packing.itemName')}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={commitRename}
            className="w-full h-8 px-2 rounded-[var(--radius-inner)] bg-[var(--surface-inset)] border border-[var(--border-input)] text-sm font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--route-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
          />
        ) : (
          <button
            type="button"
            disabled={readOnly}
            onClick={() => {
              if (!readOnly) setEditing(true);
            }}
            className={cn(
              'w-full text-start py-1.5 px-1 rounded-[var(--radius-inner)] text-sm leading-snug break-words cursor-pointer disabled:cursor-default',
              isPacked ? 'font-normal text-[var(--ink-muted)]' : 'font-medium text-[var(--ink-primary)]'
            )}
          >
            <span
              className={cn(
                'block',
                isPacked && 'line-through decoration-[var(--ink-faint)]'
              )}
            >
              {item.name}
            </span>
            {isPacked && showBagName && bagName && (
              <span className="block text-xs font-normal text-[var(--ink-muted)] mt-0.5">
                {bagName}
              </span>
            )}
          </button>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {isPacked ? (
          <IconButton
            data-item-id={item.id}
            data-item-action="unpack"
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
            data-item-id={item.id}
            data-item-action="pack"
            aria-label={t('packing.pack', { name: item.name, bag: chosenBagName })}
            title={t('packing.pack', { name: item.name, bag: chosenBagName })}
            disabled={readOnly}
            onClick={() => onPack(item.id)}
            className="h-8 w-8 text-[var(--route-ink)] hover:bg-[var(--route-primary-soft)]"
          >
            <Briefcase className="h-3.5 w-3.5" />
          </IconButton>
        )}
        <IconButton
          data-item-id={item.id}
          data-item-action="delete"
          aria-label={t('packing.deleteItem', { name: item.name })}
          title={t('packing.deleteItem', { name: item.name })}
          disabled={readOnly}
          onClick={() => onDelete(item.id)}
          className="h-8 w-8 text-[var(--ink-faint)] hover:text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    </div>
  );
}
