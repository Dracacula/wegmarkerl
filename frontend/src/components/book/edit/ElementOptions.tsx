import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { currentChoice, presentationOf, type OptionChoice, type OptionGroup } from '../config/itemOptions';
import type { ElementTint } from '../config/elementTint';
import { FOCUS } from '../config/shell';
import { TRAY } from '../config/tray';
import type { JournalElement } from '../domain/chapterTypes';
import { hasStylePreview, StylePreview } from './stylePreviews';
import { TRAY_TYPE_ICONS } from './trayIcons';

export interface ElementOptionsProps {
  element: JournalElement;
  groups: readonly OptionGroup[];
  tint: ElementTint;
  onOption(field: string, id: string): void;
  /** Touch sizing: every control reaches `TRAY.option.touchPx`. */
  touch?: boolean;
  /** Controls wrap onto further rows instead of scrolling sideways. */
  wrap?: boolean;
}

interface ControlProps {
  element: JournalElement;
  group: OptionGroup;
  choice: OptionChoice;
  tint: ElementTint;
  on: boolean;
  touch: boolean;
  onOption(field: string, id: string): void;
}

const SANS = 'var(--font-sans)';
const RING = '0 0 0 1px var(--book-rule-strong)';

function controlProps({ group, choice, on, onOption }: ControlProps, label: string) {
  return {
    type: 'button' as const,
    'data-testid': `option-${group.field}-${choice.id}`,
    'data-presentation': presentationOf(group),
    'aria-pressed': on,
    title: label,
    onClick: () => onOption(group.field, choice.id),
  };
}

function Tile(props: ControlProps) {
  const { t } = useTranslation();
  const { element, group, choice, tint, on } = props;
  const label = t(choice.labelKey);
  const picture = hasStylePreview({ type: element.type, field: group.field, choice: choice.id }) ? (
    <StylePreview type={element.type} field={group.field} choice={choice.id} />
  ) : (
    <FallbackPicture type={element.type} />
  );
  return (
    <button
      {...controlProps(props, label)}
      className={`grid flex-none place-items-center gap-1 rounded-lg border-0 p-0 text-[11px] leading-[1.1] ${FOCUS}`}
      style={{
        width: TRAY.option.tileW,
        height: TRAY.option.tileH,
        fontFamily: SANS,
        color: on ? 'var(--book-ink)' : 'var(--book-ink-2)',
        background: 'var(--book-pop)',
        boxShadow: on ? `0 0 0 1.5px ${tint.accent}` : RING,
      }}
    >
      {picture}
      <span className="line-clamp-1 max-w-full px-0.5 text-center [overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}

function FallbackPicture({ type }: { type: JournalElement['type'] }) {
  const Icon = TRAY_TYPE_ICONS[type];
  return (
    <span data-preview="fallback" className="grid place-items-center" style={{ width: TRAY.option.previewW, height: TRAY.option.previewH, color: 'var(--book-ink-3)' }}>
      <Icon aria-hidden="true" width={18} height={18} strokeWidth={1.6} />
    </span>
  );
}

function Swatch(props: ControlProps) {
  const { t } = useTranslation();
  const { choice, tint, on, touch } = props;
  const label = t(choice.labelKey);
  const hit = touch ? TRAY.option.touchPx : TRAY.option.swatchPx + 6;
  return (
    <button {...controlProps(props, label)} aria-label={label} className={`grid flex-none place-items-center rounded-full border-0 bg-transparent p-0 ${FOCUS}`} style={{ width: hit, height: hit }}>
      <span
        aria-hidden="true"
        className="block rounded-full"
        style={{
          width: TRAY.option.swatchPx,
          height: TRAY.option.swatchPx,
          background: choice.swatch,
          boxShadow: on ? `inset 0 0 0 1px rgb(0 0 0/.14), 0 0 0 2px var(--book-tray), 0 0 0 3.5px ${tint.accent}` : 'inset 0 0 0 1px rgb(0 0 0/.14)',
        }}
      />
    </button>
  );
}

function Chip(props: ControlProps) {
  const { t } = useTranslation();
  const { choice, tint, on, touch } = props;
  const label = t(choice.labelKey);
  const style: CSSProperties = {
    fontFamily: choice.fontFamily ?? SANS,
    minHeight: touch ? TRAY.option.touchPx : undefined,
    minWidth: touch ? TRAY.option.touchPx : undefined,
    color: 'var(--book-ink)',
    background: on ? `color-mix(in srgb, ${tint.accent} 16%, var(--book-pop))` : 'var(--book-pop)',
    boxShadow: on ? `0 0 0 1.5px ${tint.accent}` : RING,
  };
  return (
    <button {...controlProps(props, label)} className={`flex-none rounded-md border-0 px-[9px] py-1 text-xs ${FOCUS}`} style={style}>
      {label}
    </button>
  );
}

const CONTROL = { tile: Tile, swatch: Swatch, chip: Chip } as const;

/** What the old style popover held, laid out for the toolbox: picture tiles first, then swatches and chips under small labels. */
export function ElementOptions({ element, groups, tint, onOption, touch = false, wrap = false }: ElementOptionsProps) {
  const { t } = useTranslation();
  const tiles = groups.filter((g) => presentationOf(g) === 'tile');
  const rest = groups.filter((g) => presentationOf(g) !== 'tile');
  const controls = (g: OptionGroup) => {
    const Control = CONTROL[presentationOf(g)];
    return g.choices.map((choice) => <Control key={choice.id} element={element} group={g} choice={choice} tint={tint} on={currentChoice(element, g) === choice.id} touch={touch} onOption={onOption} />);
  };
  const restLayout = (g: OptionGroup) => {
    if (presentationOf(g) === 'swatch') return touch ? `flex ${wrap ? 'flex-wrap' : ''}` : 'grid grid-cols-3';
    return touch ? `flex gap-1.5 ${wrap ? 'flex-wrap' : ''}` : 'flex flex-col gap-1.5';
  };
  return (
    <>
      {tiles.map((g) => (
        <div key={g.field} role="group" aria-label={t(g.titleKey)} className={`flex gap-2 ${wrap ? 'flex-wrap' : 'flex-none'}`}>
          {controls(g)}
        </div>
      ))}
      {tiles.length > 0 && rest.length > 0 && <span aria-hidden="true" data-testid="option-separator" className={`w-px flex-none self-stretch ${wrap ? 'hidden' : ''}`} style={{ background: 'var(--book-rule-strong)' }} />}
      {rest.map((g) => (
        <div key={g.field} role="group" aria-label={t(g.titleKey)} className="flex flex-none flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--book-ink-3)]" style={{ fontFamily: SANS }}>
            {t(g.titleKey)}
          </span>
          <div className={restLayout(g)}>{controls(g)}</div>
        </div>
      ))}
    </>
  );
}
