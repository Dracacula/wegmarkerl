import { useTranslation } from 'react-i18next';
import { currentChoice, presentationOf, type OptionChoice, type OptionGroup } from '../config/itemOptions';
import type { ElementTint } from '../config/elementTint';
import { FOCUS } from '../config/shell';
import { TRAY } from '../config/tray';
import type { JournalElement } from '../domain/chapterTypes';
import { hasStylePreview, StylePreview } from './stylePreviews';
import { ChipControl, CONTROL_RING, ControlGroup, SwatchControl, TRAY_SANS } from './TrayControls';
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


const pick = ({ group, choice, on, touch, tint, onOption }: ControlProps, label: string) => ({
  label,
  on,
  tint,
  touch,
  testId: `option-${group.field}-${choice.id}`,
  presentation: presentationOf(group),
  onPick: () => onOption(group.field, choice.id),
});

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
      type="button"
      data-testid={`option-${group.field}-${choice.id}`}
      data-presentation={presentationOf(group)}
      aria-pressed={on}
      title={label}
      onClick={() => props.onOption(group.field, choice.id)}
      className={`grid flex-none place-items-center gap-1 rounded-lg border-0 p-0 text-[11px] leading-[1.1] ${FOCUS}`}
      style={{
        width: TRAY.option.tileW,
        height: TRAY.option.tileH,
        fontFamily: TRAY_SANS,
        color: on ? 'var(--book-ink)' : 'var(--book-ink-2)',
        background: 'var(--book-pop)',
        boxShadow: on ? `0 0 0 1.5px ${tint.accent}` : CONTROL_RING,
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
  return <SwatchControl {...pick(props, t(props.choice.labelKey))} color={props.choice.swatch!} />;
}

function Chip(props: ControlProps) {
  const { t } = useTranslation();
  return <ChipControl {...pick(props, t(props.choice.labelKey))} fontFamily={props.choice.fontFamily} />;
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
  const chosenLabel = (g: OptionGroup) => {
    const chosen = g.choices.find((choice) => choice.id === currentChoice(element, g));
    return chosen ? t(chosen.labelKey) : undefined;
  };
  const restLayout = (g: OptionGroup) => {
    const swatch = presentationOf(g) === 'swatch';
    if (!touch) return swatch ? 'flex flex-wrap' : 'flex flex-wrap gap-1.5';
    return `flex ${swatch ? '' : 'gap-1.5'} ${wrap ? 'flex-wrap' : ''}`;
  };
  const row = !touch && !wrap;
  const body = (
    <>
      {tiles.map((g) => (
        <div key={g.field} role="group" aria-label={t(g.titleKey)} className={`flex gap-2 ${wrap ? 'flex-wrap' : 'flex-none'}`}>
          {controls(g)}
        </div>
      ))}
      {tiles.length > 0 && rest.length > 0 && !row && <span aria-hidden="true" data-testid="option-separator" className={`w-px flex-none self-stretch ${wrap ? 'hidden' : ''}`} style={{ background: 'var(--book-rule-strong)' }} />}
      {rest.map((g) => (
        <ControlGroup key={g.field} title={t(g.titleKey)} value={chosenLabel(g)} wrap={wrap} grow={row} className={restLayout(g)}>
          {controls(g)}
        </ControlGroup>
      ))}
    </>
  );
  if (!row) return body;
  return (
    <div data-testid="option-row" className="flex min-w-0 flex-1 flex-wrap content-start items-start" style={{ columnGap: TRAY.option.groupGapPx, rowGap: TRAY.option.groupRowGapPx }}>
      {body}
    </div>
  );
}
