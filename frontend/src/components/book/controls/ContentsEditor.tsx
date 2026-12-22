import { EyeOff, Pencil, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CONTENTS_STYLE, PAPER_SELECTION } from '../config/frontMatter';
import { BOOK_LIMITS } from '../config/stage';
import { EditableText } from './EditableText';
import type { BookEdits } from '../state/editingApi';

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const TOOL = `grid size-[26px] place-items-center rounded-[5px] border-0 bg-[var(--book-pop)] p-0 text-[var(--book-ink-2)] shadow-[0_0_0_1px_var(--book-rule-strong)] ${FOCUS}`;

interface HeaderProps {
  heading: string;
  dedication: string;
  fallbackHeading: string;
  edits: BookEdits;
}

/** The heading and the dedication line, typed straight on the page. An empty dedication is a slim dotted tap target under the heading that takes no room, so the list lies exactly as it does when reading. */
export function ContentsHeader({ heading, dedication, fallbackHeading, edits }: HeaderProps) {
  const { t } = useTranslation();
  return (
    <header className="relative shrink-0">
      <EditableText
        as="h3"
        testId="contents-heading"
        label={t('book.contents.headingLabel')}
        value={heading}
        fallback={fallbackHeading}
        max={BOOK_LIMITS.textChars}
        className={`font-medium ${PAPER_SELECTION}`}
        style={{ fontSize: CONTENTS_STYLE.headingSize, lineHeight: 1, letterSpacing: '-0.025em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        onChange={edits.contents.setHeading}
        {...edits.field}
      />
      <div
        data-dedication-slot
        data-in-flow={dedication === '' ? 'false' : 'true'}
        style={
          dedication === ''
            ? { position: 'absolute', left: 0, right: 0, top: CONTENTS_STYLE.headingSize, height: CONTENTS_STYLE.listTop }
            : { marginTop: CONTENTS_STYLE.dedicationGap }
        }
      >
        <EditableText
          as="p"
          testId="contents-dedication"
          label={t('book.contents.dedicationLabel')}
          value={dedication}
          fallback=""
          max={BOOK_LIMITS.dedicationChars}
          className={`text-[var(--book-ink-2)] ${PAPER_SELECTION}`}
          style={{
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: CONTENTS_STYLE.dedicationLines,
            overflow: 'hidden',
            fontFamily: 'var(--font-hand)',
            fontSize: CONTENTS_STYLE.dedicationSize,
            lineHeight: `${CONTENTS_STYLE.dedicationLine}px`,
            minHeight: dedication === '' ? CONTENTS_STYLE.listTop : CONTENTS_STYLE.dedicationLine,
          }}
          onChange={edits.contents.setDedication}
          {...edits.field}
        />
      </div>
    </header>
  );
}

interface ActionsProps {
  hidden: boolean;
  shown: boolean;
  onRename(): void;
  onHide(): void;
  onShow(): void;
}

/** Rename and hide sit on the row; a hidden chapter keeps only its way back. */
export function RowActions({ hidden, shown, onRename, onHide, onShow }: ActionsProps) {
  const { t } = useTranslation();
  const reveal = hidden || shown ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100';
  return (
    <span className={`absolute top-1/2 flex -translate-y-1/2 gap-1 ${reveal}`} style={{ right: CONTENTS_STYLE.actionsRight }}>
      {hidden ? (
        <button type="button" data-testid="contents-show-again" className={TOOL} aria-label={t('book.contents.showAgain')} title={t('book.contents.showAgain')} onClick={onShow}>
          <Undo2 aria-hidden="true" width={14} height={14} />
        </button>
      ) : (
        <>
          <button type="button" data-testid="contents-rename" className={TOOL} aria-label={t('book.contents.rename')} title={t('book.contents.rename')} onClick={onRename}>
            <Pencil aria-hidden="true" width={14} height={14} />
          </button>
          <button type="button" data-testid="contents-hide" className={TOOL} aria-label={t('book.contents.hide')} title={t('book.contents.hide')} onClick={onHide}>
            <EyeOff aria-hidden="true" width={14} height={14} />
          </button>
        </>
      )}
    </span>
  );
}
