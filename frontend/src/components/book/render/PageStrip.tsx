import { useEffect, useRef, type ReactNode } from 'react';
import { Map as MapIcon, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PAGE_STRIP } from '../config/shell';
import type { StripItem } from '../domain/bookNavigation';

interface Props {
  items: readonly StripItem[];
  currentKey: string | undefined;
  onJump(index: number): void;
  /** Design mode: the brass "+" that sits behind the current page. */
  afterCurrent?: ReactNode;
}

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Phone page strip (sheet f): one numbered box per page of the chapter. */
export function PageStrip({ items, currentKey, onJump, afterCurrent }: Props) {
  const { t } = useTranslation();
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [currentKey]);

  const labelOf = (item: StripItem) =>
    item.kind === 'opener' ? t('book.strip.opener') : item.kind === 'day' ? t('book.strip.day', { number: item.dayNumber ?? '' }) : t('book.strip.custom');

  return (
    <div
      data-testid="page-strip"
      role="group"
      aria-label={t('book.strip.label')}
      className="flex w-full items-end overflow-x-auto px-4 pb-1 pt-2 [justify-content:safe_center] [scrollbar-width:none]"
      style={{ gap: PAGE_STRIP.gap }}
    >
      {items.map((item) => {
        const here = item.key === currentKey;
        return (
          <span key={item.key} className="contents">
            <button
              ref={here ? current : undefined}
              type="button"
              data-testid="page-strip-item"
              data-upcoming={item.upcoming ? 'true' : 'false'}
              aria-current={here ? 'page' : undefined}
              aria-label={labelOf(item)}
              onClick={() => onJump(item.index)}
              className={`grid shrink-0 place-items-center border-0 p-0 font-numeric text-[11px] font-semibold ${FOCUS}`}
              style={{
                width: PAGE_STRIP.boxW,
                height: PAGE_STRIP.boxH,
                borderRadius: 2,
                background: item.upcoming ? 'transparent' : 'var(--book-paper)',
                color: here ? 'var(--book-ink)' : 'var(--book-ink-3)',
                boxShadow: here
                  ? '0 0 0 2px var(--book-brass), 0 2px 5px rgb(40 30 10/.3)'
                  : item.upcoming
                    ? 'inset 0 0 0 1px var(--book-pencil)'
                    : '0 0 0 1px var(--book-desk-line), 0 1px 2px rgb(40 30 10/.15)',
                transform: here ? `translateY(-${PAGE_STRIP.raise}px)` : undefined,
              }}
            >
              {item.kind === 'opener' ? (
                <MapIcon aria-hidden="true" width={13} height={13} />
              ) : item.kind === 'day' ? (
                item.dayNumber
              ) : (
                <StickyNote aria-hidden="true" width={13} height={13} />
              )}
            </button>
            {here && afterCurrent}
          </span>
        );
      })}
    </div>
  );
}
