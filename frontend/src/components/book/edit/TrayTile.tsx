import type { ReactNode } from 'react';
import { TRAY } from '../config/tray';
import { FOCUS_TIGHT } from '../config/shell';

export interface TrayTileProps {
  testId: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  reason?: string;
  touchAction: 'pan-x' | 'pan-y';
  drag?: Record<string, string | undefined>;
  pressed?: boolean;
  badge?: string;
  onPick(): void;
}

export function TrayTile({ testId, label, icon, disabled = false, reason, touchAction, drag, pressed, badge, onPick }: TrayTileProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-tray-tile=""
      data-suggested={badge ? 'true' : undefined}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      title={reason ?? label}
      aria-description={reason}
      {...(disabled ? {} : drag)}
      onClick={() => !disabled && onPick()}
      className={`relative flex flex-none select-none flex-col items-center gap-1 border border-solid px-1 pb-[5px] pt-1.5 text-[11px] font-medium leading-[13px] ${FOCUS_TIGHT}`}
      style={{
        width: TRAY.tile.w,
        height: TRAY.tile.h,
        borderRadius: 'var(--radius-control)',
        fontFamily: 'var(--font-sans)',
        borderColor: pressed ? 'var(--book-green)' : 'var(--book-rule-strong)',
        background: pressed ? 'var(--book-green-soft)' : 'var(--book-pop)',
        boxShadow: pressed ? 'inset 0 0 0 .5px var(--book-green)' : undefined,
        color: 'var(--book-ink-2)',
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : drag ? 'grab' : 'pointer',
        touchAction,
      }}
    >
      <span data-slot="thumb" className="grid flex-none place-items-center text-[var(--book-brass-ink)]" style={{ height: TRAY.tile.thumbH }}>
        {icon}
      </span>
      {badge && (
        <span className="absolute right-0.5 top-0.5 rounded-full px-1.5 text-[9.5px] font-semibold leading-[15px]" style={{ background: 'var(--book-brass)', color: 'var(--book-on-brass)' }}>
          {badge}
        </span>
      )}
      <span className="flex min-h-0 max-w-full flex-1 items-center">
        <span data-slot="label" className="line-clamp-2 min-w-0 break-words text-center [overflow-wrap:anywhere]">
          {label}
        </span>
      </span>
    </button>
  );
}
