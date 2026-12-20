import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Copy, LayoutGrid, Library, List, Map as MapIcon, StickyNote, Trash2, WandSparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, PAGE_RAIL } from '../config/shell';
import type { StripItem, TabItem } from '../domain/bookNavigation';
import type { PageTools } from '../edit/PageFlagMenu';

export interface BookRows {
  onContents(): void;
  chapters: readonly TabItem[];
  onSelectChapter(item: TabItem): void;
}

interface Props {
  items: readonly StripItem[];
  currentKey: string | undefined;
  onJump(index: number): void;
  onClose(): void;
  tools?: PageTools | null;
  book?: BookRows;
  chaptersOpen: boolean;
  onChaptersOpen(open: boolean): void;
}

const ROW = `flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg border-0 bg-transparent px-2 text-left text-[15px] font-medium text-[var(--book-ink)] disabled:opacity-40 enabled:hover:bg-[var(--book-brass-soft)] ${FOCUS}`;
const ICON = 'shrink-0 text-[var(--book-ink-3)]';
const ACTION = `flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border-0 text-sm font-semibold disabled:opacity-45 ${FOCUS}`;

export function railLabel(item: StripItem, t: TFunction): string {
  if (item.kind === 'opener') return t('book.strip.opener');
  if (item.kind === 'custom') return t('book.strip.custom', { page: item.page ?? '' });
  return item.dayNumber !== null ? t('book.strip.day', { number: item.dayNumber }) : t('book.strip.page', { page: item.page ?? '' });
}

function caption(item: StripItem, t: TFunction): string {
  if (item.kind === 'opener') return t('book.pages.opener');
  if (item.kind === 'day' && item.dayNumber !== null) return t('book.strip.day', { number: item.dayNumber });
  return t('book.strip.page', { page: item.page ?? '' });
}

function Rail({ items, currentKey, onJump, add }: { items: readonly StripItem[]; currentKey: string | undefined; onJump(index: number): void; add: ReactNode }) {
  const { t } = useTranslation();
  const rail = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });

  const measure = () => {
    const el = rail.current;
    if (el) setFade({ start: el.scrollLeft > 1, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  };
  useEffect(() => {
    const el = rail.current;
    const here = current.current;
    if (el && here) el.scrollLeft = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
    measure();
  }, [currentKey]);

  const mask = `linear-gradient(to right, ${fade.start ? `transparent 0, #000 ${PAGE_RAIL.fade}px` : '#000 0'}, ${fade.end ? `#000 calc(100% - ${PAGE_RAIL.fade}px), transparent 100%` : '#000 100%'})`;

  return (
    <div
      ref={rail}
      data-testid="page-rail"
      role="group"
      aria-label={t('book.strip.label')}
      onScroll={measure}
      className="-mx-[18px] flex items-start overflow-x-auto overscroll-x-contain px-[18px] pb-1 pt-1 [scrollbar-width:none]"
      style={{ gap: PAGE_RAIL.gap, maskImage: mask, WebkitMaskImage: mask }}
    >
      {items.map((item) => {
        const here = item.key === currentKey;
        return (
          <button
            key={item.key}
            ref={here ? current : undefined}
            type="button"
            data-testid="page-rail-item"
            data-upcoming={item.upcoming ? 'true' : 'false'}
            aria-current={here ? 'page' : undefined}
            aria-label={railLabel(item, t)}
            onClick={() => onJump(item.index)}
            className={`flex shrink-0 flex-col items-center gap-1 border-0 bg-transparent p-0 text-[11px] ${here ? 'font-bold text-[var(--book-ink)]' : 'font-medium text-[var(--book-ink-3)]'} ${FOCUS}`}
            style={{ width: PAGE_RAIL.boxW }}
          >
            <span
              aria-hidden="true"
              className="grid place-items-center rounded-[3px] font-numeric text-[15px] font-semibold"
              style={{
                width: PAGE_RAIL.boxW,
                height: PAGE_RAIL.boxH,
                background: item.upcoming ? 'transparent' : 'var(--book-paper)',
                color: here ? 'var(--book-ink)' : 'var(--book-ink-3)',
                boxShadow: here ? '0 0 0 2px var(--book-brass)' : item.upcoming ? 'inset 0 0 0 1px var(--book-pencil)' : '0 0 0 1px var(--book-rule-strong)',
              }}
            >
              {item.kind === 'opener' ? <MapIcon width={18} height={18} /> : item.kind === 'day' ? (item.dayNumber ?? item.page) : <StickyNote width={18} height={18} />}
            </span>
            <span aria-hidden="true" className="max-w-full truncate">{caption(item, t)}</span>
          </button>
        );
      })}
      {add}
    </div>
  );
}

function PageActionRows({ tools, run }: { tools: PageTools; run(fn: () => void): () => void }) {
  const { t } = useTranslation();
  const { page, can, fillMode } = tools.flag;
  const { actions } = tools;
  const opener = page.kind === 'opener';

  return (
    <>
      {!opener && (
        <div className="mt-3 flex gap-2">
          <button type="button" data-testid="page-move-earlier" disabled={!can.moveEarlier} onClick={() => actions.move(page.id, -1)} className={ACTION} style={{ background: 'var(--book-brass-soft)', color: 'var(--book-ink)' }}>
            <ArrowLeft aria-hidden="true" width={16} height={16} />
            {t('book.sheet.earlier')}
          </button>
          <button type="button" data-testid="page-move-later" disabled={!can.moveLater} onClick={() => actions.move(page.id, 1)} className={ACTION} style={{ background: 'var(--book-brass-soft)', color: 'var(--book-ink)' }}>
            <ArrowRight aria-hidden="true" width={16} height={16} />
            {t('book.sheet.later')}
          </button>
          <button type="button" data-testid="page-delete" onClick={run(() => actions.remove(page.id))} className={ACTION} style={{ background: 'var(--book-danger-soft)', color: 'var(--book-danger-ink)' }}>
            <Trash2 aria-hidden="true" width={16} height={16} />
            {t('book.sheet.delete')}
          </button>
        </div>
      )}
      <div className="mt-2 flex flex-col">
        {opener ? (
          <button type="button" data-testid="page-fill-mode" onClick={run(actions.fillMode)} className={ROW}>
            <WandSparkles aria-hidden="true" width={18} height={18} className={ICON} />
            {t('book.fill.menu')}
          </button>
        ) : (
          <>
            <button type="button" data-testid="page-change-layout" onClick={run(() => actions.changeLayout(page.id))} className={ROW}>
              <LayoutGrid aria-hidden="true" width={18} height={18} className={ICON} />
              {t('book.pages.menu.changeLayout')}
            </button>
            {can.arrangeAgain && (
              <button type="button" data-testid="page-arrange-again" onClick={run(() => actions.arrangeAgain(page.id))} className={ROW}>
                <WandSparkles aria-hidden="true" width={18} height={18} className={ICON} />
                <span className="min-w-0 flex-1">{t('book.pages.menu.arrangeAgain')}</span>
                <small className="text-xs font-normal text-[var(--book-ink-3)]">{t(`book.fill.modes.${fillMode}.name`)}</small>
              </button>
            )}
            <button type="button" data-testid="page-duplicate" disabled={!can.duplicate} onClick={run(() => actions.duplicate(page.id))} className={ROW}>
              <Copy aria-hidden="true" width={18} height={18} className={ICON} />
              {t('book.pages.menu.duplicate')}
            </button>
          </>
        )}
      </div>
    </>
  );
}

function ChapterList({ book, onPick, onBack }: { book: BookRows; onPick(item: TabItem): void; onBack(): void }) {
  const { t } = useTranslation();
  return (
    <>
      <button type="button" onClick={onBack} className={`${ROW} mb-1 text-[var(--book-ink-3)]`}>
        <ChevronLeft aria-hidden="true" width={18} height={18} className={ICON} />
        {t('book.nav.back')}
      </button>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {book.chapters.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              data-testid="phone-chapter"
              aria-current={item.active ? 'true' : undefined}
              onClick={() => onPick(item)}
              className={`${ROW} py-2.5`}
              style={{ fontWeight: item.active ? 600 : 500, background: item.active ? 'var(--book-brass-soft)' : undefined }}
            >
              <span className="min-w-0 flex-1 break-words">{item.kind === 'contents' ? t('book.tabs.contents') : item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function PageSheet({ items, currentKey, onJump, onClose, tools, book, chaptersOpen, onChaptersOpen }: Props) {
  const { t } = useTranslation();
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  if (chaptersOpen && book) {
    return (
      <ChapterList
        book={book}
        onBack={() => onChaptersOpen(false)}
        onPick={(item) => {
          onClose();
          book.onSelectChapter(item);
        }}
      />
    );
  }

  const chapterTabs = book?.chapters.filter((item) => item.kind === 'chapter') ?? [];
  const activeAt = chapterTabs.findIndex((item) => item.active);
  const count = activeAt >= 0 ? t('book.sheet.chapterCount', { current: activeAt + 1, total: chapterTabs.length }) : String(chapterTabs.length);

  return (
    <>
      {items.length > 0 && (
        <Rail
          items={items}
          currentKey={currentKey}
          onJump={(index) => {
            onClose();
            onJump(index);
          }}
          add={tools?.add}
        />
      )}
      {tools && <PageActionRows tools={tools} run={run} />}
      {book && (
        <div className={`flex flex-col ${items.length > 0 || tools ? 'mt-2 border-0 border-t border-solid border-[var(--book-rule)] pt-2' : ''}`}>
          <button type="button" data-testid="page-sheet-contents" onClick={run(book.onContents)} className={ROW}>
            <List aria-hidden="true" width={18} height={18} className={ICON} />
            {t('book.tabs.contents')}
          </button>
          <button type="button" data-testid="page-sheet-chapters" onClick={() => onChaptersOpen(true)} className={ROW}>
            <Library aria-hidden="true" width={18} height={18} className={ICON} />
            <span className="min-w-0 flex-1">{t('book.nav.chapters')}</span>
            <span className="font-numeric text-[13px] font-medium text-[var(--book-ink-3)]">{count}</span>
            <ChevronRight aria-hidden="true" width={16} height={16} className={ICON} />
          </button>
        </div>
      )}
    </>
  );
}
