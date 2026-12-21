import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CHAPTER_INK_MIX, INDEX_STYLE } from '../../config/contentsDesigns';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { dayRangeSummary } from '../../domain/contentsDays';
import { MoreButton, rowBox, TRUNCATE } from './parts';
import type { ContentsDesignProps, ContentsEntry } from './types';

const folioOf = (pageNumber: number | null) => (pageNumber === null ? '' : String(pageNumber).padStart(2, '0'));

/** Big folios, a colour key on the fore-edge, and the days collapsed to a range. */
export function IndexDesign({ entries, item, title, editing, onPress, onJump }: ContentsDesignProps) {
  const { t } = useTranslation();

  const summary = (entry: ContentsEntry) => {
    if (entry.hidden) return t('book.contents.hidden');
    const range = dayRangeSummary({ total: entry.dayTotal, shownNumbers: entry.days.map((d) => d.dayNumber) });
    if (range.kind === 'count') return t('book.contents.index.days', { count: range.count });
    const span = range.from === range.to ? t('book.page.day', { number: range.from }) : t('book.contents.index.range', { from: range.from, to: range.to });
    if (range.more === 0) return span;
    return (
      <>
        {span},{' '}
        <MoreButton count={range.more} onPress={() => onJump(entry.leafKey)} className="relative z-[1]" />
      </>
    );
  };

  return entries.map((entry) => {
    const typing = editing(entry);
    const planned = entry.planned && !entry.hidden;
    const folio: CSSProperties = { width: INDEX_STYLE.folioW, fontSize: INDEX_STYLE.folioSize, lineHeight: 1, color: `color-mix(in srgb, ${entry.colour} ${CHAPTER_INK_MIX}%, var(--book-ink))` };
    const titleNode = (
      <b className={`block font-medium ${planned ? 'italic text-[var(--book-pencil)]' : ''} ${entry.hidden ? 'text-[var(--book-pencil)] line-through' : ''}`} style={{ ...(typing ? {} : TRUNCATE), fontSize: INDEX_STYLE.titleSize, lineHeight: '20px' }}>
        {title(entry)}
      </b>
    );
    return item(
      entry,
      <div
        data-testid="index-row"
        className="relative flex items-center rounded-md hover:bg-[var(--book-brass-soft)] has-[[data-primary]:focus-visible]:outline-2 has-[[data-primary]:focus-visible]:outline-offset-2 has-[[data-primary]:focus-visible]:outline-[var(--book-focus)]"
        style={{ ...rowBox(CONTENTS_STYLE.chapterRowH), paddingLeft: CONTENTS_STYLE.rowBleed }}
      >
        <span data-testid="contents-page-number" aria-hidden="true" className="font-numeric shrink-0 font-semibold tabular-nums" style={folio}>
          {folioOf(entry.pageNumber)}
        </span>
        <div className="min-w-0 flex-1 text-left" style={{ paddingRight: 8 }}>
          {typing ? (
            titleNode
          ) : (
            <button type="button" data-primary="" onClick={() => onPress(entry)} className="block w-full border-0 bg-transparent p-0 text-left outline-none after:absolute after:inset-0 after:content-['']">
              {titleNode}
            </button>
          )}
          <small className="font-numeric block text-[var(--book-ink-3)]" style={{ ...TRUNCATE, fontSize: INDEX_STYLE.subSize, lineHeight: '15px', letterSpacing: '0.03em' }}>
            {summary(entry)}
          </small>
        </div>
        <i aria-hidden="true" data-testid="index-key" className="absolute top-1/2" style={{ right: -(CONTENTS_STYLE.right - CONTENTS_STYLE.rowBleed), width: INDEX_STYLE.keyW, height: INDEX_STYLE.keyH, marginTop: -INDEX_STYLE.keyH / 2, background: entry.colour, borderRadius: `${INDEX_STYLE.keyRadius}px 0 0 ${INDEX_STYLE.keyRadius}px` }} />
      </div>
    );
  });
}
