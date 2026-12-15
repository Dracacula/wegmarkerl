import { useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PackingBagDto, PackingListDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from '@/components/ui';
import { bagCount, cleanPackingName, type PackingOp } from './packingModel';

export const MAX_PACKING_BAGS = 8;

export interface BagBarProps {
  list: PackingListDto;
  chosenBagId: string;
  onChoose: (bagId: string) => void;
  run: (op: PackingOp) => void;
  onDeleteBag?: (bagId: string) => void;
  getBagCount?: (bagId: string) => number;
  disabled: boolean;
  isDragging?: boolean;
}

function DroppableBagChip({
  bag,
  count,
  selected,
  disabled,
  isDragging,
  onSelect,
}: {
  bag: PackingBagDto;
  count: number;
  selected: boolean;
  disabled: boolean;
  isDragging: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `bag:${bag.id}`,
    disabled,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-pressed={selected}
      data-drop="bag"
      onClick={onSelect}
      className={cn(
        'inline-flex items-center gap-2 h-9 sm:h-8 px-3.5 rounded-[var(--radius-pill)] text-[13px] font-semibold whitespace-nowrap select-none cursor-pointer transition-[background-color,color,box-shadow] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none',
        isOver
          ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)] shadow-none'
          : selected
          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1.5px_var(--route-primary)]'
          : 'bg-[var(--surface)] text-[var(--ink-secondary)] shadow-[inset_0_0_0_1px_var(--border-input)] hover:bg-[var(--surface-hover)]',
        isDragging &&
          !isOver &&
          'outline-[1.5px] outline-dashed outline-[var(--route-primary)] outline-offset-2'
      )}
    >
      <span className="truncate max-w-[140px]">{bag.name}</span>
      <span
        className={cn(
          'font-numeric text-xs font-medium tabular-nums',
          isOver
            ? 'text-[var(--ink-inverse)]'
            : selected
            ? 'text-[var(--route-ink)]'
            : 'text-[var(--ink-muted)]'
        )}
      >
        {count}
      </span>
    </button>
  );
}

function InlineBagInput({
  initialValue,
  ariaLabel,
  placeholder,
  onCommit,
  onCancel,
}: {
  initialValue: string;
  ariaLabel: string;
  placeholder: string;
  onCommit: (cleaned: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    const cleaned = cleanPackingName(value);
    if (cleaned) {
      onCommit(cleaned);
    } else {
      onCancel();
    }
  };

  const cancel = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    onCancel();
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      maxLength={80}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      }}
      onBlur={commit}
      className="h-9 sm:h-8 w-40 px-3 rounded-[var(--radius-pill)] bg-[var(--surface-inset)] border border-[var(--route-primary)] text-[13px] font-semibold text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
    />
  );
}

export function BagBar({
  list,
  chosenBagId,
  onChoose,
  run,
  onDeleteBag,
  getBagCount,
  disabled,
  isDragging = false,
}: BagBarProps) {
  const { t } = useTranslation();
  const [addingBag, setAddingBag] = useState(false);
  const [renamingBagId, setRenamingBagId] = useState<string | null>(null);
  const focusRenameRef = useRef(false);

  const chosenBag = list.bags.find((b) => b.id === chosenBagId) ?? list.bags[0];
  const atBagLimit = list.bags.length >= MAX_PACKING_BAGS;
  const canRemove = list.bags.length > 1;

  const handleAddCommit = (name: string) => {
    const id = crypto.randomUUID();
    setAddingBag(false);
    run({ type: 'putBag', id, name });
    onChoose(id);
  };

  const handleRenameCommit = (bag: PackingBagDto, name: string) => {
    setRenamingBagId(null);
    if (name !== bag.name) {
      run({ type: 'putBag', id: bag.id, name });
    }
  };

  return (
    <div
      role="group"
      aria-label={t('packing.bags')}
      className="flex flex-wrap items-center gap-1.5"
    >
      {list.bags.map((bag) =>
        renamingBagId === bag.id ? (
          <InlineBagInput
            key={bag.id}
            initialValue={bag.name}
            ariaLabel={t('packing.bagName')}
            placeholder={t('packing.bagName')}
            onCommit={(name) => handleRenameCommit(bag, name)}
            onCancel={() => setRenamingBagId(null)}
          />
        ) : (
          <DroppableBagChip
            key={bag.id}
            bag={bag}
            count={getBagCount ? getBagCount(bag.id) : bagCount(list, bag.id)}
            selected={bag.id === chosenBag?.id}
            disabled={disabled}
            isDragging={isDragging}
            onSelect={() => onChoose(bag.id)}
          />
        )
      )}

      {addingBag && (
        <InlineBagInput
          initialValue=""
          ariaLabel={t('packing.bagName')}
          placeholder={t('packing.bagName')}
          onCommit={handleAddCommit}
          onCancel={() => setAddingBag(false)}
        />
      )}

      <IconButton
        aria-label={t('packing.addBag')}
        title={t('packing.addBag')}
        disabled={disabled || atBagLimit || addingBag}
        onClick={() => setAddingBag(true)}
        className="h-8 w-8 rounded-[var(--radius-pill)] text-[var(--ink-secondary)]"
      >
        <Plus className="h-4 w-4" />
      </IconButton>

      {chosenBag && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              aria-label={t('packing.bagActions', { bag: chosenBag.name })}
              title={t('packing.bagActions', { bag: chosenBag.name })}
              disabled={disabled}
              className="h-8 w-8 rounded-[var(--radius-pill)] text-[var(--ink-muted)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(e) => {
              if (focusRenameRef.current) {
                e.preventDefault();
                focusRenameRef.current = false;
              }
            }}
          >
            <DropdownMenuItem
              onSelect={() => {
                focusRenameRef.current = true;
                setRenamingBagId(chosenBag.id);
              }}
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              <span>{t('packing.renameBag', { bag: chosenBag.name })}</span>
            </DropdownMenuItem>
            {canRemove && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  tone="danger"
                  onSelect={() => {
                    if (onDeleteBag) {
                      onDeleteBag(chosenBag.id);
                    } else {
                      run({ type: 'deleteBag', id: chosenBag.id });
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('packing.removeBag', { bag: chosenBag.name })}</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
