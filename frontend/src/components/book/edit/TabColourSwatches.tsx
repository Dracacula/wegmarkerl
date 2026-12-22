import { useTranslation } from 'react-i18next';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { MARKER_TINT } from '../config/markerKinds';
import { TAB_COLOURS } from '../domain/catalog';
import { choice, ControlGroup, SwatchControl } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';

interface Props extends TrayPanelContext {
  value: string | undefined;
  brass?: { color: string; label: string };
  onPick(colour: string): void;
}

export function TabColourSwatches({ value, brass, onPick, touch, wrap }: Props) {
  const { t } = useTranslation();
  return (
    <ControlGroup title={t('book.markers.options.colour')} wrap={wrap} layout="chips">
      {TAB_COLOURS.map((id) => (
        <SwatchControl key={id} color={(id === 'brass' && brass?.color) || CHAPTER_COLOUR_TOKENS[id]} testId={`marker-colour-${id}`} label={(id === 'brass' && brass?.label) || t(`book.tabs.toolbox.colours.${id}`)} {...choice(value === id, () => onPick(id))} tint={MARKER_TINT} touch={touch} />
      ))}
    </ControlGroup>
  );
}
