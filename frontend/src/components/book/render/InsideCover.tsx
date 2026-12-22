import { BookOpen, Pencil, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PAPER_SELECTION, ENDPAPER, PLATE_TAG } from '../config/frontMatter';
import { BOOK_LIMITS } from '../config/stage';
import { effectiveBookplateName, effectiveNameLine, type JournalBookDocument } from '../domain/bookDocument';
import { EditableText } from '../controls/EditableText';
import type { BookEdits } from '../state/editingApi';
import { bookplateDesignIdOf, bookplateDesignOf } from './bookplate';

const DOTS = `radial-gradient(circle, var(--book-ep-dot) 0 1.6px, transparent 2.1px)`;
const ENDPAPER_BG = `${DOTS} 0 0/${ENDPAPER.grid}px ${ENDPAPER.grid}px, ${DOTS} ${ENDPAPER.grid / 2}px ${ENDPAPER.grid / 2}px/${ENDPAPER.grid}px ${ENDPAPER.grid}px, var(--book-ep-bg)`;
const KRAFT_TAG =
  'inline-flex items-center gap-[7px] rounded-[2px] bg-[var(--book-kraft)] px-2.5 pt-1 pb-0.5 text-sm font-bold leading-[1.3] text-[var(--book-ink)] shadow-[0_1px_2px_rgb(40_30_10/.3)] -rotate-[1.5deg]';

/** The patterned endpaper with the chosen bookplate design; the plate follows the cover's name line until it is overwritten. */
export function InsideCover({ book, displayName, edits }: { book: JournalBookDocument; displayName: string; edits?: BookEdits }) {
  const { t } = useTranslation();
  const name = effectiveBookplateName(book, displayName).trim();
  const own = book.bookplate.nameOverride !== undefined;
  const designId = bookplateDesignIdOf(book.bookplate.design);
  const design = bookplateDesignOf(book.bookplate.design);
  const note = book.bookplate.note ?? '';
  const Design = design.Render;
  return (
    <div data-testid="book-endpaper" className="absolute inset-0" style={{ background: ENDPAPER_BG }}>
      <div className="absolute" style={design.box}>
        <div data-testid="book-bookplate" data-design={designId}>
          <Design
            name={(style) =>
              edits ? (
                <EditableText
                  testId="book-bookplate-name"
                  label={t('book.bookplate.nameLabel')}
                  value={book.bookplate.nameOverride ?? ''}
                  fallback={effectiveNameLine(book, displayName)}
                  max={BOOK_LIMITS.textChars}
                  className={PAPER_SELECTION}
                  style={style}
                  onChange={edits.bookplate.setName}
                  {...edits.field}
                />
              ) : (
                name && (
                  <b data-testid="book-bookplate-name" className="block font-normal" style={style}>
                    {name}
                  </b>
                )
              )
            }
            note={(style) =>
              edits ? (
                <EditableText
                  testId="book-bookplate-note"
                  label={t('book.bookplate.noteLabel')}
                  placeholder={t('book.bookplate.notePlaceholder')}
                  value={note}
                  fallback=""
                  max={BOOK_LIMITS.textChars}
                  className={PAPER_SELECTION}
                  style={style}
                  onChange={edits.bookplate.setNote}
                  {...edits.field}
                />
              ) : (
                note && (
                  <span data-testid="book-bookplate-note" className="block" style={style}>
                    {note}
                  </span>
                )
              )
            }
          />
        </div>
        {edits && (
          <div className="flex flex-col items-start" style={{ marginTop: PLATE_TAG.resetGap, gap: PLATE_TAG.resetGap / 2, paddingLeft: PLATE_TAG.inset }}>
            <span data-testid="bookplate-tag" data-own={own ? 'true' : undefined} className={KRAFT_TAG} style={{ fontFamily: 'var(--font-hand)' }}>
              {own ? <Pencil aria-hidden="true" width={14} height={14} className="text-[var(--book-brass-ink)]" /> : <BookOpen aria-hidden="true" width={14} height={14} className="text-[var(--book-brass-ink)]" />}
              {own ? t('book.bookplate.own') : t('book.bookplate.follows')}
            </span>
            {own && (
              <button
                type="button"
                data-testid="bookplate-follow-cover"
                onClick={edits.bookplate.follow}
                className="inline-flex h-9 items-center gap-[7px] rounded-full border-0 bg-[var(--book-pop)] px-3.5 text-[13px] font-semibold text-[var(--book-ink)] shadow-[var(--book-shadow-pop)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]"
              >
                <Undo2 aria-hidden="true" width={15} height={15} className="text-[var(--book-brass-ink)]" />
                {t('book.bookplate.followAgain')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
