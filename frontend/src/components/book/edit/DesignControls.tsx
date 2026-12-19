import type { ReactNode } from 'react';
import { BookOpen, Check, PencilRuler, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BookHistoryApi } from '../state/useBook';

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const SEGMENT = `inline-flex h-8 items-center gap-1.5 rounded-full border-0 px-3 text-sm font-semibold text-[var(--book-desk-ink)] ${FOCUS}`;

/** Read | Design, as a radio pair in the middle of the app header. */
export function ModeSwitch({ design, onChange }: { design: boolean; onChange(design: boolean): void }) {
  const { t } = useTranslation();
  const segment = (on: boolean, testId: string, label: string, icon: ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={on === design}
      data-testid={testId}
      onClick={() => onChange(on)}
      className={SEGMENT}
      style={{ background: on === design ? 'var(--book-pop)' : 'transparent', boxShadow: on === design ? '0 0 0 1px var(--book-desk-line), 0 1px 2px rgb(40 30 10/.12)' : undefined }}
    >
      {icon}
      <span className="max-sm:sr-only">{label}</span>
    </button>
  );
  return (
    <div role="radiogroup" aria-label={t('book.design.modeLabel')} className="inline-flex gap-0.5 rounded-full p-0.5" style={{ background: 'var(--book-brass-soft)' }}>
      {segment(false, 'read-toggle', t('book.design.read'), <BookOpen aria-hidden="true" width={15} height={15} />)}
      {segment(true, 'design-toggle', t('book.design.toggle'), <PencilRuler aria-hidden="true" width={15} height={15} />)}
    </div>
  );
}

const HEADER_BUTTON = `grid size-8 place-items-center rounded-full border-0 p-0 text-[var(--book-ink)] disabled:opacity-40 ${FOCUS}`;
const QUIET_RING = '0 0 0 1px var(--book-rule-strong)';

/** Undo and redo while designing, as the header's 32 px icon buttons. */
export function UndoRedoButtons({ history }: { history: BookHistoryApi }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex gap-1.5">
      <button type="button" aria-label={t('book.design.undo')} title={t('book.design.undoTitle')} data-testid="design-undo" disabled={!history.canUndo} onClick={history.undo} className={HEADER_BUTTON} style={{ boxShadow: QUIET_RING }}>
        <Undo2 aria-hidden="true" width={17} height={17} />
      </button>
      <button type="button" aria-label={t('book.design.redo')} title={t('book.design.redoTitle')} data-testid="design-redo" disabled={!history.canRedo} onClick={history.redo} className={HEADER_BUTTON} style={{ boxShadow: QUIET_RING }}>
        <Redo2 aria-hidden="true" width={17} height={17} />
      </button>
    </span>
  );
}

export function DoneButton({ onDone, iconOnly = false }: { onDone(): void; iconOnly?: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid="design-done"
      onClick={onDone}
      title={iconOnly ? t('book.design.done') : undefined}
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border-0 text-sm font-semibold ${iconOnly ? 'w-8 p-0' : 'px-3.5'} ${FOCUS}`}
      style={{ background: 'var(--book-green)', color: 'var(--book-on-green)' }}
    >
      <Check aria-hidden="true" width={15} height={15} />
      {iconOnly ? <span className="sr-only">{t('book.design.done')}</span> : <span>{t('book.design.done')}</span>}
    </button>
  );
}
