import type { ReactNode } from 'react';
import { TRAY } from '../config/tray';

const FOCUS = 'outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

export interface TrayTileProps {
  testId: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  /** Why the tile is off: it becomes the tooltip and the description. */
  reason?: string;
  /** The side sheet scrolls down, so a tile must leave vertical pans to it. */
  touchAction: 'pan-x' | 'pan-y';
  /** Data attributes that make the tile a drag source. */
  drag?: Record<string, string | undefined>;
  onPick(): void;
}

/** A tray item: tap picks it, a drag carries it. A disabled one stays in the tray with its reason as the tooltip and cannot be picked up. */
export function TrayTile({ testId, label, icon, disabled = false, reason, touchAction, drag, onPick }: TrayTileProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-disabled={disabled || undefined}
      title={reason ?? label}
      aria-description={reason}
      {...(disabled ? {} : drag)}
      onClick={() => !disabled && onPick()}
      className={`flex flex-none select-none flex-col items-center justify-center gap-1 rounded-[10px] border-0 px-0.5 text-[11.5px] font-semibold leading-[1.15] ${FOCUS}`}
      style={{
        width: TRAY.tile.w,
        height: TRAY.tile.h,
        fontFamily: 'var(--font-sans)',
        background: 'var(--book-paper)',
        color: 'var(--book-ink-2)',
        boxShadow: '0 0 0 1px var(--book-rule-strong), 0 2px 3px -1px rgb(40 30 10/.2)',
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'grab',
        touchAction,
      }}
    >
      <span className="grid place-items-center text-[var(--book-brass-ink)]" style={{ height: TRAY.sticker.previewPx }}>
        {icon}
      </span>
      <span className="line-clamp-2 max-w-full break-words text-center [overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}
