import { useDroppable } from '@dnd-kit/core';
import { useTranslation } from 'react-i18next';
import type { PackingListDto } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface PackingDockProps {
  list: PackingListDto;
  chosenBagId: string;
  packedCount?: number;
  totalCount?: number;
  bumpKey?: number;
  disabled?: boolean;
  isDragging?: boolean;
}

function SuitcaseIllustration() {
  return (
    <svg
      viewBox="0 0 200 170"
      aria-hidden="true"
      className="block w-full h-auto"
    >
      <path
        d="M78 36V21a9 9 0 0 1 9-9h26a9 9 0 0 1 9 9v15"
        fill="none"
        stroke="var(--ink-primary)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <rect
        x="24"
        y="34"
        width="152"
        height="118"
        rx="16"
        fill="var(--route-primary)"
      />
      <path
        d="M62 46v94M100 46v94M138 46v94"
        stroke="rgb(255 255 255 / 0.16)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="24" y="80" width="152" height="9" fill="rgb(0 0 0 / 0.18)" />
      <rect
        x="89"
        y="75"
        width="22"
        height="19"
        rx="4"
        fill="var(--walk-accent)"
      />
      <rect
        x="46"
        y="152"
        width="20"
        height="10"
        rx="4"
        fill="var(--ink-primary)"
      />
      <rect
        x="134"
        y="152"
        width="20"
        height="10"
        rx="4"
        fill="var(--ink-primary)"
      />
      <path
        d="M122 27l22 12"
        stroke="var(--ink-primary)"
        strokeWidth="2"
      />
      <rect
        x="138"
        y="34"
        width="36"
        height="22"
        rx="4"
        fill="var(--surface)"
        stroke="var(--walk-accent)"
        strokeWidth="2.5"
        transform="rotate(16 156 45)"
      />
    </svg>
  );
}

export function PackingDock({
  list,
  chosenBagId,
  packedCount,
  totalCount,
  bumpKey = 0,
  disabled = false,
  isDragging = false,
}: PackingDockProps) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: 'dock',
    disabled,
  });

  const chosenBag = list.bags.find((b) => b.id === chosenBagId) ?? list.bags[0];
  const effectivePackedCount = packedCount ?? list.packedCount;
  const effectiveTotalCount = totalCount ?? list.totalCount;
  const progressRatio =
    effectiveTotalCount > 0 ? effectivePackedCount / effectiveTotalCount : 0;

  return (
    <aside
      ref={setNodeRef}
      aria-label={t('packing.dockLabel')}
      data-drop="dock"
      className={cn(
        'md:sticky md:top-4 rounded-[var(--radius-card)] border-[1.5px] px-4 py-5 flex flex-col items-center text-center gap-2 transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none',
        isOver
          ? 'bg-[var(--route-primary-soft)] border-solid border-[var(--route-primary)]'
          : isDragging
          ? 'bg-[var(--surface)]/80 border-dashed border-[var(--route-primary)]'
          : 'bg-[var(--surface)]/65 border-dashed border-[var(--border-strong)]'
      )}
    >
      <div
        key={bumpKey}
        className={cn(
          'w-[144px] transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
          isOver && '-translate-y-1 scale-[1.05] motion-reduce:transform-none',
          bumpKey > 0 && 'atlas-dock-bump'
        )}
      >
        <SuitcaseIllustration />
      </div>

      <div className="space-y-0.5">
        <p
          aria-hidden="true"
          className="font-numeric text-[40px] leading-none font-semibold text-[var(--ink-primary)] tabular-nums"
        >
          {effectivePackedCount}
        </p>
        <p className="text-sm text-[var(--ink-muted)] font-numeric tabular-nums">
          {t('packing.packedTotal', {
            packed: effectivePackedCount,
            total: effectiveTotalCount,
          })}
        </p>
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-[var(--surface-inset)] overflow-hidden my-1"
        aria-hidden="true"
      >
        <div
          className="h-full w-full bg-[var(--route-primary)] origin-left transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {list.bags.length > 1 && chosenBag && (
        <p className="text-xs font-medium text-[var(--route-ink)]">
          {t('packing.packingInto', { bag: chosenBag.name })}
        </p>
      )}

      <p className="text-xs text-[var(--ink-muted)] leading-relaxed text-balance">
        {t('packing.dockHint')}
      </p>
    </aside>
  );
}
