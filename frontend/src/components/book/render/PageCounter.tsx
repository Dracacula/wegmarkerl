import { forwardRef } from 'react';
import { List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, PHONE_CIRCLE } from '../config/shell';
import { chromeButtonStyle } from './chromeButtonStyle';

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
      className={`${PHONE_CIRCLE} mx-0.5 gap-1 px-2.5 font-numeric text-[14px] font-semibold tabular-nums ${FOCUS}`}
      style={chromeButtonStyle({ open, tintOpen: true })}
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
