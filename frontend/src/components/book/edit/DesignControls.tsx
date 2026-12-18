import { PencilRuler, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BookHistoryApi } from '../state/useBook';

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const ICON_BUTTON = `grid size-9 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-desk-ink)] disabled:opacity-40 ${FOCUS}`;

interface Props {
  design: boolean;
  onToggle(): void;
  history: BookHistoryApi;
}

/** The mode switch sits in the desk bar; undo and redo only matter while designing. */
export function DesignControls({ design, onToggle, history }: Props) {
  const { t } = useTranslation();
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      {design && (
        <>
          <button type="button" data-testid="design-undo" aria-label={t('book.design.undo')} title={t('book.design.undo')} disabled={!history.canUndo} onClick={history.undo} className={ICON_BUTTON}>
            <Undo2 aria-hidden="true" width={17} height={17} />
          </button>
          <button type="button" data-testid="design-redo" aria-label={t('book.design.redo')} title={t('book.design.redo')} disabled={!history.canRedo} onClick={history.redo} className={ICON_BUTTON}>
            <Redo2 aria-hidden="true" width={17} height={17} />
          </button>
        </>
      )}
      <button
        type="button"
        data-testid="design-toggle"
        aria-pressed={design}
        onClick={onToggle}
        className={`inline-flex h-9 items-center gap-1.5 rounded-full border-0 px-3 text-sm font-semibold text-[var(--book-desk-ink)] ${FOCUS}`}
        style={{
          background: design ? 'var(--book-brass-soft)' : 'transparent',
          boxShadow: design ? 'inset 0 -2px 0 var(--book-brass)' : '0 0 0 1px var(--book-desk-line)',
        }}
      >
        <PencilRuler aria-hidden="true" width={16} height={16} />
        <span className="max-sm:sr-only">{t('book.design.toggle')}</span>
      </button>
    </div>
  );
}
