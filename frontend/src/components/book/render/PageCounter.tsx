import { forwardRef } from 'react';
import { List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, TOUCH_HIT_Y } from '../config/shell';

export interface PagePosition {
  current: number;
  total: number;
}

interface Props {
  position: PagePosition | null;
  open: boolean;
  onOpen(): void;
}

export const PageCounter = forwardRef<HTMLButtonElement, Props>(function PageCounter({ position, open, onOpen }, ref) {
  const { t } = useTranslation();
  return (
    <button
      ref={ref}
      type="button"
      data-testid="page-counter"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={position ? t('book.sheet.counter', { current: position.current, total: position.total }) : t('book.sheet.counterNone')}
      onClick={onOpen}
      className={`${TOUCH_HIT_Y} inline-flex h-9 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full border-0 px-2.5 font-numeric text-[14px] font-semibold tabular-nums ${FOCUS}`}
      style={{
        background: open ? 'var(--book-brass-soft)' : 'var(--book-pop)',
        color: 'var(--book-ink)',
        boxShadow: open ? '0 0 0 1.5px var(--book-brass)' : '0 0 0 1px var(--book-rule-strong)',
      }}
    >
      {position ? (
        <>
          <span>{position.current}</span>
          <span aria-hidden="true" className="text-[var(--book-ink-3)]">/</span>
          <span>{position.total}</span>
        </>
      ) : (
        <List aria-hidden="true" width={18} height={18} />
      )}
    </button>
  );
});
