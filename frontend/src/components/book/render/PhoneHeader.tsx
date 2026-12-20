import type { ReactNode } from 'react';
import { ArrowLeft, PencilRuler } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS, DESK_BAR_H, TOUCH_GAP } from '../config/shell';
import { DoneButton, ModeSwitch, UndoRedoButtons } from '../edit/DesignControls';
import type { BookHistoryApi } from '../state/useBook';

interface Props {
  title: string;
  subtitle?: string;
  design: boolean;
  onBack(): void;
  onDesign(on: boolean): void;
  history: BookHistoryApi;
  sync?: ReactNode;
  /** Share, or chapter settings for a role without Share; designing only. */
  designAction?: ReactNode;
  /** The save check at the end of the design bar. */
  status?: ReactNode;
  /** Share and chapter settings while reading. */
  chapterMenu?: ReactNode;
  /** The page counter that opens the page sheet. */
  counter?: ReactNode;
  /** Add to today, while reading. */
  quickAdd?: ReactNode;
}

const ICON = `grid size-9 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] disabled:opacity-40 ${FOCUS}`;

export function PhoneHeader({ title, subtitle, design, onBack, onDesign, history, sync, designAction, status, chapterMenu, counter, quickAdd }: Props) {
  const { t } = useTranslation();
  if (design) {
    return (
      <header data-testid="phone-header" className={`flex shrink-0 items-center ${TOUCH_GAP} px-2 text-[var(--book-desk-ink)]`} style={{ height: DESK_BAR_H }}>
        <ModeSwitch design onChange={onDesign} touch />
        <div className="min-w-0 flex-1" />
        {status}
        <UndoRedoButtons history={history} touch />
        {counter}
        {designAction}
        <DoneButton onDone={() => onDesign(false)} iconOnly touch />
      </header>
    );
  }
  return (
    <header data-testid="phone-header" className="flex shrink-0 items-center gap-0.5 pl-1.5 pr-2 text-[var(--book-desk-ink)]" style={{ height: DESK_BAR_H }}>
      <button type="button" aria-label={t('book.nav.back')} onClick={onBack} className={ICON}>
        <ArrowLeft aria-hidden="true" width={20} height={20} />
      </button>
      <div className="min-w-0 flex-1 px-1.5">
        <b className="block truncate text-base font-semibold leading-[1.15]" style={{ fontFamily: 'var(--font-serif)' }}>
          {title}
        </b>
        {subtitle && <small className="block truncate text-xs text-[var(--book-desk-muted)]">{subtitle}</small>}
      </div>
      {sync}
      {quickAdd}
      {counter}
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
    </header>
  );
}
