import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { DIVIDERS, TAB_COLOURS } from '../domain/catalog';
import type { ChapterTabLook } from '../domain/chapterTabs';
import { ChipControl, choice, ControlGroup, OptionPanel, SwatchControl } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from '../state/editingApi';

interface Props extends TrayPanelContext {
  tripId: string;
  look: ChapterTabLook;
  edits: BookEdits;
}

/** A chapter's tab in the toolbox: its colour and divider style. Each pick is one undo step. */
export function ChapterTabOptions({ tripId, look, edits, touch, wrap }: Props) {
  const { t } = useTranslation();
  return (
    <OptionPanel touch={touch} wrap={wrap}>
      <ControlGroup title={t('book.tabs.toolbox.colour')} wrap={wrap} layout="chips">
        {TAB_COLOURS.map((id) => (
          <SwatchControl key={id} color={CHAPTER_COLOUR_TOKENS[id]} testId={`chapter-tab-colour-${id}`} label={t(`book.tabs.toolbox.colours.${id}`)} {...choice(look.colour === id, () => edits.contents.setChapterTab(tripId, { colour: id }))} tint={COVER_TINT} touch={touch} />
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.tabs.toolbox.divider')} wrap={wrap} layout="chips">
        {DIVIDERS.map((id) => (
          <ChipControl key={id} testId={`chapter-tab-divider-${id}`} label={t(`book.tabs.toolbox.dividers.${id}`)} {...choice(look.divider === id, () => edits.contents.setChapterTab(tripId, { divider: id }))} tint={COVER_TINT} touch={touch} />
        ))}
      </ControlGroup>
    </OptionPanel>
  );
}
