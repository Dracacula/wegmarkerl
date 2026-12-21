import type { CSSProperties, ReactNode } from 'react';
import type { ElementTint } from '../config/elementTint';
import { FOCUS } from '../config/shell';
import { TRAY } from '../config/tray';

export const TRAY_SANS = 'var(--font-sans)';
export const CONTROL_RING = '0 0 0 1px var(--book-rule-strong)';

interface ControlProps {
  label: string;
  on: boolean;
  tint: ElementTint;
  /** Touch sizing: the control reaches `TRAY.option.touchPx`. */
  touch: boolean;
  testId: string;
  presentation?: string;
  onPick(): void;
}

const buttonProps = ({ label, on, testId, presentation, onPick }: ControlProps) => ({
  type: 'button' as const,
  'data-testid': testId,
  'data-presentation': presentation,
  'aria-pressed': on,
  title: label,
  onClick: onPick,
});

/** A round colour sample, ringed in the tint while on. */
export function SwatchControl({ color, ...control }: ControlProps & { color: string }) {
  const { label, on, tint, touch } = control;
  const hit = touch ? TRAY.option.touchPx : TRAY.option.swatchPx + 6;
  return (
    <button {...buttonProps(control)} aria-label={label} className={`grid flex-none place-items-center rounded-full border-0 bg-transparent p-0 ${FOCUS}`} style={{ width: hit, height: hit }}>
      <span
        aria-hidden="true"
        className="block rounded-full"
        style={{
          width: TRAY.option.swatchPx,
          height: TRAY.option.swatchPx,
          background: color,
          boxShadow: on ? `inset 0 0 0 1px rgb(0 0 0/.14), 0 0 0 2px var(--book-tray), 0 0 0 3.5px ${tint.accent}` : 'inset 0 0 0 1px rgb(0 0 0/.14)',
        }}
      />
    </button>
  );
}

/** A text chip, tinted while on. `children` replace the label's text (a picture beside it, say); the label stays the name. */
export function ChipControl({ fontFamily, children, ...control }: ControlProps & { fontFamily?: string; children?: ReactNode }) {
  const { label, on, tint, touch } = control;
  const style: CSSProperties = {
    fontFamily: fontFamily ?? TRAY_SANS,
    minHeight: touch ? TRAY.option.touchPx : undefined,
    minWidth: touch ? TRAY.option.touchPx : undefined,
    color: 'var(--book-ink)',
    background: on ? `color-mix(in srgb, ${tint.accent} 16%, var(--book-pop))` : 'var(--book-pop)',
    boxShadow: on ? `0 0 0 1.5px ${tint.accent}` : CONTROL_RING,
  };
  return (
    <button {...buttonProps(control)} className={`inline-flex flex-none items-center justify-center gap-1.5 rounded-md border-0 px-[9px] py-1 text-xs ${FOCUS}`} style={style}>
      {children ?? label}
    </button>
  );
}

/** A plain action (not a choice): no pressed state. */
export function ActionControl({ label, touch, testId, disabled, onPick, children }: { label: string; touch: boolean; testId: string; disabled?: boolean; onPick(): void; children?: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onPick}
      className={`inline-flex flex-none items-center justify-center gap-1.5 rounded-md border-0 px-[9px] py-1 text-xs disabled:opacity-40 ${FOCUS}`}
      style={{ fontFamily: TRAY_SANS, minHeight: touch ? TRAY.option.touchPx : undefined, minWidth: touch ? TRAY.option.touchPx : undefined, color: 'var(--book-ink)', background: 'var(--book-pop)', boxShadow: CONTROL_RING }}
    >
      {children}
    </button>
  );
}

/** Controls under a small caption, optionally naming the current choice. */
export function ControlGroup({ title, value, className, wrap = false, grow = false, children }: { title: string; value?: string; className: string; wrap?: boolean; grow?: boolean; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={title || undefined}
      data-grow={grow || undefined}
      className={`flex min-w-0 flex-col gap-1 ${grow ? 'grow shrink' : 'flex-none'} ${wrap ? 'max-w-full' : ''}`}
      style={grow ? { flexBasis: TRAY.option.groupBasisPx } : undefined}
    >
      <span className="text-[11px] font-medium text-[var(--book-ink-3)]" style={{ fontFamily: TRAY_SANS }}>
        {title || '\u00a0'}
        {value && <b className="ml-1 font-semibold text-[var(--book-ink-2)]">{value}</b>}
      </span>
      <div className={className}>{children}</div>
    </div>
  );
}

/** The desk tray's panel: the groups lie in one wrapping row. */
export function OptionRow({ children }: { children: ReactNode }) {
  return (
    <div data-testid="option-row" className="flex min-w-0 flex-1 flex-wrap content-start items-start" style={{ columnGap: TRAY.option.groupGapPx, rowGap: TRAY.option.groupRowGapPx }}>
      {children}
    </div>
  );
}
