import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { dividerStyleOf } from '../config/chapterTabs';
import { CHAPTER_COLOUR_TOKENS, CHAPTER_INK_TOKENS } from '../config/contentsDesigns';
import { clippedTabMark, TAB_STYLE, TABS, tabPadding, UNDER_COVER_CLIP } from '../config/shell';
import type { TabItem } from '../domain/bookNavigation';

const LABEL_STYLE: CSSProperties = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: TABS.labelLines,
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  lineHeight: TABS.labelLineHeight,
  maxHeight: TABS.labelMax,
};

interface ChapterTabsProps {
  items: readonly TabItem[];
  hidden: number;
  /** The book is closed: the cover's board lies over the paper edge the tabs start at. */
  underCover?: boolean;
  onSelect(item: TabItem): void;
  onMore(): void;
}

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Fore-edge index tabs, one per chapter; Contents comes first. */
export function ChapterTabs({ items, hidden, underCover = false, onSelect, onMore }: ChapterTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      className="absolute flex flex-col"
      style={{ top: TABS.top, left: `calc(100% - ${TABS.overlap}px)`, gap: TABS.gap, zIndex: TABS.z, clipPath: underCover ? UNDER_COVER_CLIP : undefined }}
    >
      {items.map((item) => {
        const coloured = item.kind === 'chapter' && item.colour !== undefined;
        const shape = dividerStyleOf(item.divider);
        const tab = (
          <button
            key={item.key}
            type="button"
            data-testid={item.kind === 'chapter' ? 'chapter-tab' : 'contents-tab'}
            data-divider={coloured ? (item.divider ?? 'index') : undefined}
            aria-current={item.active ? 'true' : undefined}
            aria-label={item.kind === 'chapter' ? t('book.tabs.chapter', { title: item.label }) : t('book.tabs.contents')}
            onClick={() => onSelect(item)}
            className={`overflow-hidden text-center ${FOCUS}`}
            style={{
              writingMode: 'vertical-rl',
              minHeight: TABS.minHeight,
              maxHeight: TABS.maxHeight,
              padding: tabPadding(coloured ? shape.tailPad : 0),
              borderRadius: coloured ? shape.radius : TAB_STYLE.radius,
              ...(coloured
                ? {
                    clipPath: shape.clip,
                    background: CHAPTER_COLOUR_TOKENS[item.colour!],
                    color: CHAPTER_INK_TOKENS[item.colour!],
                    boxShadow: shape.clip ? undefined : item.active ? TAB_STYLE.shadowActiveColour : TAB_STYLE.shadowIdle,
                  }
                : {
                    background: item.active ? 'var(--book-paper)' : 'var(--book-paper-warm)',
                    color: item.active ? 'var(--book-ink)' : 'var(--book-ink-3)',
                    boxShadow: item.active ? TAB_STYLE.shadowActive : TAB_STYLE.shadowIdle,
                  }),
              font: TAB_STYLE.font,
            }}
          >
            <span data-tab-label style={LABEL_STYLE}>
              {item.label}
            </span>
          </button>
        );
        if (!coloured || !shape.clip) return tab;
        // Around every clipped tab, open or not: adding it on opening would remount the button and drop focus.
        return (
          <span key={item.key} className="flex flex-col" style={{ filter: item.active ? clippedTabMark(TAB_STYLE.colourMark) : undefined }}>
            {tab}
          </span>
        );
      })}
      {hidden > 0 && (
        <button
          type="button"
          data-testid="more-tabs"
          onClick={onMore}
          className={`text-[var(--book-desk-muted)] ${FOCUS}`}
          style={{ writingMode: 'vertical-rl', font: TAB_STYLE.moreFont, padding: '4px 0', marginLeft: TABS.moreInset }}
        >
          {t('book.tabs.more', { count: hidden })}
        </button>
      )}
    </div>
  );
}
