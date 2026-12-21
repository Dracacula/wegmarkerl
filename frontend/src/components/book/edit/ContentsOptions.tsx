import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import type { JournalBookContents } from '../domain/bookDocument';
import { CONTENTS_OPTIONS } from '../domain/catalog';
import { resolveContentsDays } from '../domain/contentsDays';
import { ChipControl, ControlGroup, OptionRow } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from './useBookEdits';

interface Props extends TrayPanelContext {
  contents: JournalBookContents;
  /** Chapters listed on the contents, for the days the book shows while it follows the auto rule. */
  listedChapters: number;
  edits: BookEdits;
}

/** The contents page's look in the toolbox: its design and how many days it lists. Each pick is one undo step. */
export function ContentsOptions({ contents, listedChapters, edits, touch, wrap }: Props) {
  const { t } = useTranslation();
  const days = resolveContentsDays(contents.days, listedChapters);
  const layout = `flex gap-1.5 ${wrap || !touch ? 'flex-wrap' : ''}`;
  const body = (
    <>
      <ControlGroup title={t('book.contents.toolbox.design')} wrap={wrap} className={layout}>
        {CONTENTS_OPTIONS.designs.map((id) => (
          <ChipControl key={id} testId={`contents-design-${id}`} label={t(`book.contents.toolbox.designs.${id}`)} on={contents.design === id} tint={COVER_TINT} touch={touch} onPick={() => contents.design !== id && edits.contents.setLook({ design: id })} />
        ))}
      </ControlGroup>
      <ControlGroup title={t('book.contents.toolbox.days')} wrap={wrap} className={layout}>
        {CONTENTS_OPTIONS.days.map((id) => (
          <ChipControl key={id} testId={`contents-days-${id}`} label={t(`book.contents.toolbox.daysOptions.${id}`)} on={days === id} tint={COVER_TINT} touch={touch} onPick={() => days !== id && edits.contents.setLook({ days: id as JournalBookContents['days'] })} />
        ))}
      </ControlGroup>
    </>
  );
  return !touch && !wrap ? <OptionRow>{body}</OptionRow> : body;
}
