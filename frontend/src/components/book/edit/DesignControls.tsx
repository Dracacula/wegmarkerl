import type { ReactNode } from 'react';
import { BookOpen, Check, PencilRuler, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BookHistoryApi } from '../state/useBook';

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const ICON_BUTTON = `grid size-9 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] disabled:opacity-40 ${FOCUS}`;
const SEGMENT = `inline-flex h-8 items-center gap-1.5 rounded-full border-0 px-3 text-sm font-semibold text-[var(--book-desk-ink)] ${FOCUS}`;

/** Read | Design, as a radio pair in the middle of the desk bar. */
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

interface EndProps {
  design: boolean;
  onDone(): void;
  history: BookHistoryApi;
}

/** Undo and redo stay while designing; Done leaves the mode. */
export function DesignBarEnd({ design, onDone, history }: EndProps) {
  const { t } = useTranslation();
  if (!design) return null;
  return (
    <>
      <button type="button" aria-label={t('book.design.undo')} title={t('book.design.undo')} data-testid="design-undo" disabled={!history.canUndo} onClick={history.undo} className={ICON_BUTTON}>
        <Undo2 aria-hidden="true" width={17} height={17} />
      </button>
      <button type="button" aria-label={t('book.design.redo')} title={t('book.design.redo')} data-testid="design-redo" disabled={!history.canRedo} onClick={history.redo} className={ICON_BUTTON}>
        <Redo2 aria-hidden="true" width={17} height={17} />
      </button>
      <button
        type="button"
        data-testid="design-done"
        onClick={onDone}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-0 px-3.5 text-sm font-semibold ${FOCUS}`}
        style={{ background: 'var(--book-brass)', color: 'var(--book-on-brass)', boxShadow: 'inset 0 1px 0 rgb(255 255 255/.4), 0 1px 2px rgb(40 30 10/.25)' }}
      >
        <Check aria-hidden="true" width={15} height={15} />
        <span className="max-sm:sr-only">{t('book.design.done')}</span>
      </button>
    </>
  );
}
