import { Crop } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { currentChoice, presentationOf, type OptionChoice, type OptionGroup } from '../config/itemOptions';
import type { ElementTint } from '../config/elementTint';
import { resolveNoteDesign } from '../config/noteDesigns';
import { resolveNotePaperTint } from '../config/palettes';
import { TRAY } from '../config/tray';
import type { JournalElement, NoteElement, StickyDesign } from '../domain/chapterTypes';
import { StickyDesignPicture } from '../render/StickyPaper';
import { hasStylePreview, StylePreview } from './stylePreviews';
import { ActionControl, ChipControl, ControlGroup, OptionRow, PictureTile, SwatchControl, SwitchOption } from './TrayControls';
import { TRAY_TYPE_ICONS } from './trayIcons';

export interface ElementOptionsProps {
  element: JournalElement;
  groups: readonly OptionGroup[];
  tint: ElementTint;
  onOption(field: string, id: string): void;
  /** Opens the fit step; absent for elements without a photo. */
  onFit?(): void;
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

/** A sticky design is pictured on the note's own paper. */
function StickyPicture({ element, design }: { element: JournalElement; design: StickyDesign }) {
  const note = element as NoteElement;
  const paper = resolveNotePaperTint(note.stickyColor ?? resolveNoteDesign(note.variant).defaultTint);
  return <StickyDesignPicture design={design} paper={paper.bgHex} ink={paper.textHex} />;
}

function Tile(props: ControlProps) {
  const { t } = useTranslation();
  const { element, group, choice } = props;
  const picture =
    group.field === 'stickyDesign' ? (
      <StickyPicture element={element} design={choice.id as StickyDesign} />
    ) : hasStylePreview({ type: element.type, field: group.field, choice: choice.id }) ? (
      <StylePreview type={element.type} field={group.field} choice={choice.id} />
    ) : (
      <FallbackPicture type={element.type} />
    );
  return <PictureTile {...pick(props, t(choice.labelKey))} picture={picture} />;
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
export function ElementOptions({ element, groups, tint, onOption, onFit, touch = false, wrap = false }: ElementOptionsProps) {
  const { t } = useTranslation();
  const tiles = groups.filter((g) => presentationOf(g) === 'tile');
  const rest = groups.filter((g) => presentationOf(g) !== 'tile');
  const controls = (g: OptionGroup) => {
    const presentation = presentationOf(g);
    if (presentation === 'switch') {
      return <SwitchOption label={t(g.titleKey)} on={currentChoice(element, g) === 'on'} touch={touch} testId={`option-${g.field}`} onChange={(on) => onOption(g.field, on ? 'on' : 'off')} />;
    }
    const Control = CONTROL[presentation];
    return g.choices.map((choice) => <Control key={choice.id} element={element} group={g} choice={choice} tint={tint} on={currentChoice(element, g) === choice.id} touch={touch} onOption={onOption} />);
  };
  const chosenLabel = (g: OptionGroup) => {
    const chosen = g.toggle ? undefined : g.choices.find((choice) => choice.id === currentChoice(element, g));
    return chosen ? t(chosen.labelKey) : undefined;
  };
  const restLayout = (g: OptionGroup) => `flex ${presentationOf(g) === 'swatch' ? '' : 'gap-1.5'} ${wrap ? 'flex-wrap' : ''}`;
  const row = !touch && !wrap;
  const body = (
    <>
      {tiles.map((g) => (
        <ControlGroup key={g.field} title={t(g.titleKey)} wrap={wrap} className={`flex gap-2 ${wrap ? 'flex-wrap' : ''}`}>
          {controls(g)}
        </ControlGroup>
      ))}
      {tiles.length > 0 && rest.length > 0 && !row && <span aria-hidden="true" data-testid="option-separator" className={`w-px flex-none self-stretch ${wrap ? 'hidden' : ''}`} style={{ background: 'var(--book-rule-strong)' }} />}
      {rest.map((g) => (
        <ControlGroup key={g.field} title={t(g.titleKey)} value={chosenLabel(g)} wrap={wrap} className={restLayout(g)}>
          {controls(g)}
        </ControlGroup>
      ))}
      {onFit && (
        <ControlGroup title="" wrap={wrap} className="flex">
          <ActionControl testId="option-fit-photo" label={t('book.photoFit.title')} touch={touch} onPick={onFit}>
            <Crop aria-hidden="true" width={14} height={14} />
            {t('book.photoFit.title')}
          </ActionControl>
        </ControlGroup>
      )}
    </>
  );
  if (!row) return body;
  return <OptionRow>{body}</OptionRow>;
}
