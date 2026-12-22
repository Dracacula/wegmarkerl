import { useTranslation } from 'react-i18next';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { MARKER_TINT } from '../config/markerKinds';
import { TAB_COLOURS } from '../domain/catalog';
import { ControlGroup, SwatchControl } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';

interface Props extends TrayPanelContext {
  value: string | undefined;
  /** What brass stands for where it follows the cover. */
  brass?: { color: string; label: string };
  onPick(colour: string): void;
}

/** The book's tab colours as swatches, for ribbons and marker tabs. */
export function TabColourSwatches({ value, brass, onPick, touch, wrap }: Props) {
  const { t } = useTranslation();
  return (
    <ControlGroup title={t('book.markers.options.colour')} wrap={wrap} className={`flex gap-1.5 ${wrap ? 'flex-wrap' : ''}`}>
      {TAB_COLOURS.map((id) => (
        <SwatchControl key={id} color={(id === 'brass' && brass?.color) || CHAPTER_COLOUR_TOKENS[id]} testId={`marker-colour-${id}`} label={(id === 'brass' && brass?.label) || t(`book.tabs.toolbox.colours.${id}`)} on={value === id} tint={MARKER_TINT} touch={touch} onPick={() => value !== id && onPick(id)} />
      ))}
    </ControlGroup>
  );
}
