import { useTranslation } from 'react-i18next';
import { PHONE_FLAGS } from '../config/chapterTabs';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS } from '../config/shell';
import type { TabItem } from '../domain/bookNavigation';
import { useYieldingPress } from '../yieldToItem';

interface Props {
  items: readonly TabItem[];
  onOpen(): void;
  /** While something is selected its handles and toolbar may reach under the strip. */
  inert?: boolean;
  /** While designing, the today ribbon on the open page may lie under the strip's press area and goes first. */
  behindRibbon?: boolean;
  /** The book is closed: its board covers the paper edge the flags start at. */
  underCover?: boolean;
}

/** The chapter tabs on a phone: one strip of colour flags beside the page. A tap anywhere on it opens the chapter list, which names them. */
export function PhoneChapterFlags({ items, onOpen, inert = false, behindRibbon = false, underCover = false }: Props) {
  const { t } = useTranslation();
  const press = useYieldingPress();
  return (
    <div
      className="absolute"
      style={{ zIndex: behindRibbon ? BOOK_LAYERS.todayRibbon - 1 : BOOK_LAYERS.chapterTabs, left: '100%', top: 0, width: 0, height: 0, transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: '0 0' }}
    >
      <button
        type="button"
        data-testid="chapter-flags"
        aria-label={t('book.nav.chapters')}
        data-turn-through="true"
        {...press.props}
        onClick={(e) => press.keeps(e) && onOpen()}
        className={`absolute flex flex-col items-end border-0 bg-transparent p-0 ${FOCUS}`}
        style={{ left: PHONE_FLAGS.width - PHONE_FLAGS.hit, top: PHONE_FLAGS.top, width: PHONE_FLAGS.hit, gap: PHONE_FLAGS.gap, cursor: 'pointer', pointerEvents: inert ? 'none' : undefined }}
      >
        {items.map((item) => (
          <span
            key={item.key}
            aria-hidden="true"
            data-testid="chapter-flag"
            data-active={item.active ? 'true' : undefined}
            className="block"
            style={{
              width: underCover ? PHONE_FLAGS.width : `calc(${PHONE_FLAGS.width}px + ${BOOK_FRAME.margin}px * var(${BOOK_SCALE_VAR}, 1))`,
              height: PHONE_FLAGS.flagH,
              borderRadius: PHONE_FLAGS.radius,
              background: item.colour ? CHAPTER_COLOUR_TOKENS[item.colour] : 'var(--book-paper-warm)',
              clipPath: PHONE_FLAGS.clip,
              boxShadow: item.active ? PHONE_FLAGS.activeShadow : PHONE_FLAGS.shadow,
            }}
          />
        ))}
      </button>
    </div>
  );
}
