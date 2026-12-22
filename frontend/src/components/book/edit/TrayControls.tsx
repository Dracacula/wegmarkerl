import type { CSSProperties, ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import type { ElementTint } from '../config/elementTint';
import { FOCUS } from '../config/shell';
import { TRAY } from '../config/tray';
import type { TrayPanelContext } from './TrayFrame';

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

/** A pick of what is already on does nothing, so it adds no undo step. */
export const choice = (on: boolean, onPick: () => void) => ({
  on,
  onPick: () => {
    if (!on) onPick();
  },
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

/** A choice shown as a picture over its name. */
export function PictureTile({ picture, ...control }: ControlProps & { picture: ReactNode }) {
  const { label, on, tint } = control;
  return (
    <button
      {...buttonProps(control)}
      className={`grid flex-none place-items-center gap-1 rounded-lg border-0 p-0 text-[11px] leading-[1.1] ${FOCUS}`}
      style={{ width: TRAY.option.tileW, height: TRAY.option.tileH, fontFamily: TRAY_SANS, color: on ? 'var(--book-ink)' : 'var(--book-ink-2)', background: 'var(--book-pop)', boxShadow: on ? `0 0 0 1.5px ${tint.accent}` : CONTROL_RING }}
    >
      {picture}
      <span className="line-clamp-1 max-w-full px-0.5 pb-px text-center [overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}

/** The app's switch, with a touch-sized press area around it. */
export function SwitchOption({ label, on, touch, testId, onChange }: { label: string; on: boolean; touch: boolean; testId: string; onChange(on: boolean): void }) {
  return (
    <label className="grid flex-none cursor-pointer place-items-center" style={{ minWidth: touch ? TRAY.option.touchPx : undefined, minHeight: touch ? TRAY.option.touchPx : undefined }}>
      <Switch data-testid={testId} aria-label={label} checked={on} onCheckedChange={onChange} className={`data-[state=checked]:bg-[var(--book-green)] ${FOCUS}`} />
    </label>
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

const GROUP_LAYOUT = { chips: 'flex gap-1.5', tiles: 'flex gap-2', swatches: 'flex' } as const;

/** Controls under a small caption, optionally naming the current choice. Every group's controls sit in a box of one height, so groups line up. */
export function ControlGroup({ title, value, layout, wrap = false, children }: { title: string; value?: string; layout?: keyof typeof GROUP_LAYOUT; wrap?: boolean; children: ReactNode }) {
  const className = layout ? `${GROUP_LAYOUT[layout]} ${wrap ? 'flex-wrap' : ''}` : 'flex';
  return (
    <div role="group" aria-label={title || undefined} className={`flex min-w-0 flex-none flex-col gap-1.5 ${wrap ? 'max-w-full' : ''}`}>
      <span className="whitespace-nowrap text-[11px] font-medium leading-[11px] text-[var(--book-ink-3)]" style={{ fontFamily: TRAY_SANS }}>
        {title || '\u00a0'}
        {value && <b className="ml-1 font-semibold text-[var(--book-ink-2)]">{value}</b>}
      </span>
      <div className={`items-center ${className}`} style={{ minHeight: TRAY.option.tileH }}>
        {children}
      </div>
    </div>
  );
}

function OptionRow({ children }: { children: ReactNode }) {
  return (
    <div data-testid="option-row" className="flex flex-none items-center" style={{ columnGap: TRAY.option.groupGapPx }}>
      {children}
    </div>
  );
}

/** A tray panel's groups. In the desk tray they lie in one row that the panel scrolls sideways. */
export function OptionPanel({ touch, wrap, children }: TrayPanelContext & { children: ReactNode }) {
  return !touch && !wrap ? <OptionRow>{children}</OptionRow> : <>{children}</>;
}
