import type { ReactNode } from 'react';
import { ArrowLeft, Check, PencilRuler, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, DESK_BAR_H } from '../config/shell';
import type { BookHistoryApi } from '../state/useBook';

interface Props {
  title: string;
  subtitle?: string;
  design: boolean;
  onBack(): void;
  onDesign(on: boolean): void;
  history: BookHistoryApi;
  sync?: ReactNode;
  pageMenu?: ReactNode;
  /** Share and chapter settings while reading; designing folds them into the page menu. */
  chapterMenu?: ReactNode;
}

const ICON = `grid size-9 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] disabled:opacity-40 ${FOCUS}`;

/** A 44 px target while designing, where undo and redo sit next to the page menu. */
const DESIGN_ICON = ICON.replace('size-9', 'size-11');

export function PhoneHeader({ title, subtitle, design, onBack, onDesign, history, sync, pageMenu, chapterMenu }: Props) {
  const { t } = useTranslation();
  return (
    <header data-testid="phone-header" className="flex shrink-0 items-center gap-0.5 pl-1.5 pr-2 text-[var(--book-desk-ink)]" style={{ height: DESK_BAR_H }}>
      {design ? (
        <button
          type="button"
          data-testid="design-done"
          onClick={() => onDesign(false)}
          className={`relative ml-1.5 inline-flex h-[34px] shrink-0 before:absolute before:-inset-[5px] before:content-[''] items-center gap-1.5 rounded-full border-0 px-3 text-sm font-semibold ${FOCUS}`}
          style={{ background: 'var(--book-green)', color: 'var(--book-on-green)' }}
        >
          <Check aria-hidden="true" width={15} height={15} />
          {t('book.design.done')}
        </button>
      ) : (
        <button type="button" aria-label={t('book.nav.back')} onClick={onBack} className={ICON}>
          <ArrowLeft aria-hidden="true" width={20} height={20} />
        </button>
      )}
      <div className="min-w-0 flex-1 px-1.5">
        <b className="block truncate text-base font-semibold leading-[1.15]" style={{ fontFamily: 'var(--font-serif)' }}>
          {title}
        </b>
        {subtitle && <small className="block truncate text-xs text-[var(--book-desk-muted)]">{subtitle}</small>}
      </div>
      {sync}
      {design ? (
        <>
          <button type="button" data-testid="design-undo" aria-label={t('book.design.undo')} disabled={!history.canUndo} onClick={history.undo} className={DESIGN_ICON}>
            <Undo2 aria-hidden="true" width={19} height={19} />
          </button>
          <button type="button" data-testid="design-redo" aria-label={t('book.design.redo')} disabled={!history.canRedo} onClick={history.redo} className={DESIGN_ICON}>
            <Redo2 aria-hidden="true" width={19} height={19} />
          </button>
          {pageMenu}
        </>
      ) : (
        <>
          <button
            type="button"
            data-testid="design-toggle"
            onClick={() => onDesign(true)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-0 px-3 text-sm font-semibold ${FOCUS}`}
            style={{ background: 'var(--book-pop)', color: 'var(--book-desk-ink)', boxShadow: '0 0 0 1px var(--book-desk-line), 0 1px 2px rgb(40 30 10/.12)' }}
          >
            <PencilRuler aria-hidden="true" width={15} height={15} />
            {t('book.design.toggle')}
          </button>
          {chapterMenu}
        </>
      )}
    </header>
  );
}
