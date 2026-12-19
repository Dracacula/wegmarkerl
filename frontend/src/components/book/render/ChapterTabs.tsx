import { useTranslation } from 'react-i18next';
import { RIBBON, RIBBON_STYLE, TAB_STYLE, TABS } from '../config/shell';
import { PhoneRibbon } from './PhoneRibbon';
import type { TabItem } from '../domain/bookNavigation';

interface ChapterTabsProps {
  items: readonly TabItem[];
  hidden: number;
  onSelect(item: TabItem): void;
  onMore(): void;
}

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Fore-edge index tabs, one per chapter; Contents comes first. */
export function ChapterTabs({ items, hidden, onSelect, onMore }: ChapterTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      className="absolute z-0 flex flex-col"
      style={{ top: TABS.top, left: `calc(100% - ${TABS.overlap}px)`, gap: TABS.gap }}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          data-testid={item.kind === 'chapter' ? 'chapter-tab' : 'contents-tab'}
          aria-current={item.active ? 'true' : undefined}
          aria-label={item.kind === 'chapter' ? t('book.tabs.chapter', { title: item.label }) : t('book.tabs.contents')}
          onClick={() => onSelect(item)}
          className={`overflow-hidden text-ellipsis whitespace-nowrap text-center ${FOCUS}`}
          style={{
            writingMode: 'vertical-rl',
            minHeight: TABS.minHeight,
            maxHeight: TABS.maxHeight,
            padding: item.active ? TAB_STYLE.paddingActive : TAB_STYLE.paddingIdle,
            borderRadius: TAB_STYLE.radius,
            background: item.active ? 'var(--book-paper)' : 'var(--book-paper-warm)',
            color: item.active ? 'var(--book-ink)' : 'var(--book-ink-3)',
            font: TAB_STYLE.font,
            boxShadow: item.active ? TAB_STYLE.shadowActive : TAB_STYLE.shadowIdle,
          }}
        >
          {item.label}
        </button>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          data-testid="more-tabs"
          onClick={onMore}
          className={`ml-3.5 text-[var(--book-desk-muted)] ${FOCUS}`}
          style={{ writingMode: 'vertical-rl', font: TAB_STYLE.moreFont, padding: '4px 0' }}
        >
          {t('book.tabs.more', { count: hidden })}
        </button>
      )}
    </div>
  );
}

export type RibbonPlacement = 'spread' | 'cover' | 'single';

/** The ribbon always marks today; on the desk its tail sticks out of the book and opens that page. */
export function TodayRibbon({ placement, date, latest, onOpen }: { placement: RibbonPlacement; date: string; latest: boolean; onOpen(): void }) {
  const { t } = useTranslation();
  if (placement === 'single') return <PhoneRibbon date={date} latest={latest} onOpen={onOpen} />;
  return (
    <button
      type="button"
      data-testid="today-ribbon"
      aria-label={t(latest ? 'book.ribbon.goToLatest' : 'book.ribbon.goToToday', { date })}
      onClick={onOpen}
      className={`absolute z-[4] border-0 p-0 ${FOCUS}`}
      style={{
        width: RIBBON.w,
        left: placement === 'cover' ? RIBBON.coverLeft : RIBBON.spreadLeft,
        top: `calc(100% - ${RIBBON.tailTopInset}px)`,
        height: RIBBON.tailH,
        background: 'var(--book-ribbon)',
        boxShadow: RIBBON_STYLE.shadow,
        clipPath: RIBBON_STYLE.clip,
      }}
    />
  );
}
