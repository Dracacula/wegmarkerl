import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../config/elementTint';
import type { JournalBookplate } from '../domain/bookDocument';
import { BOOKPLATE_OPTIONS } from '../domain/catalog';
import { bookplateDesignIdOf } from '../render/bookplate';
import { ChipControl, ControlGroup, OptionRow } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from './useBookEdits';

interface Props extends TrayPanelContext {
  bookplate: JournalBookplate;
  edits: BookEdits;
}

/** The bookplate's look in the toolbox: which plate it is. Each pick is one undo step. */
export function BookplateOptions({ bookplate, edits, touch, wrap }: Props) {
  const { t } = useTranslation();
  const current = bookplateDesignIdOf(bookplate.design);
  const layout = `flex gap-1.5 ${wrap || !touch ? 'flex-wrap' : ''}`;
  const body = (
    <ControlGroup title={t('book.bookplate.toolbox.design')} wrap={wrap} className={layout}>
      {BOOKPLATE_OPTIONS.designs.map((id) => (
        <ChipControl key={id} testId={`bookplate-design-${id}`} label={t(`book.bookplate.toolbox.designs.${id}`)} on={current === id} tint={COVER_TINT} touch={touch} onPick={() => current !== id && edits.bookplate.setDesign(id)} />
      ))}
    </ControlGroup>
  );
  return !touch && !wrap ? <OptionRow>{body}</OptionRow> : body;
}
