import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { DIVIDERS, TAB_COLOURS } from '../domain/catalog';
import type { ChapterTabLook } from '../domain/chapterTabs';
import { ChipControl, ControlGroup, OptionRow, SwatchControl } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from './useBookEdits';

interface Props extends TrayPanelContext {
  tripId: string;
  look: ChapterTabLook;
  edits: BookEdits;
}

/** A chapter's tab in the toolbox: its colour and divider style. Each pick is one undo step. */
export function ChapterTabOptions({ tripId, look, edits, touch, wrap }: Props) {
  const { t } = useTranslation();
  const layout = `flex gap-1.5 ${wrap || !touch ? 'flex-wrap' : ''}`;
  const body = (
    <>
      <ControlGroup title={t('book.tabs.toolbox.colour')} wrap={wrap} className={layout}>
        {TAB_COLOURS.map((id) => (
          <SwatchControl key={id} color={CHAPTER_COLOUR_TOKENS[id]} testId={`chapter-tab-colour-${id}`} label={t(`book.tabs.toolbox.colours.${id}`)} on={look.colour === id} tint={COVER_TINT} touch={touch} onPick={() => look.colour !== id && edits.contents.setChapterTab(tripId, { colour: id })} />
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.tabs.toolbox.divider')} wrap={wrap} className={layout}>
        {DIVIDERS.map((id) => (
          <ChipControl key={id} testId={`chapter-tab-divider-${id}`} label={t(`book.tabs.toolbox.dividers.${id}`)} on={look.divider === id} tint={COVER_TINT} touch={touch} onPick={() => look.divider !== id && edits.contents.setChapterTab(tripId, { divider: id })} />
        ))}
      </ControlGroup>
    </>
  );
  return !touch && !wrap ? <OptionRow>{body}</OptionRow> : body;
}
