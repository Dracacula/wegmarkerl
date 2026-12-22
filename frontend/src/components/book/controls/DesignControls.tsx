import type { ReactNode } from 'react';
import { Eye, PencilRuler, Redo2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui';
import { FOCUS, PHONE_CIRCLE } from '../config/shell';
import type { BookHistoryApi } from '../state/useBook';

type Mode = 'read' | 'design';

/** Read | Design, as the app's segmented control: labelled on the desk, icon-only in a rounded track on the phone. */
export function ModeSwitch({ design, onChange, touch = false }: { design: boolean; onChange(design: boolean): void; touch?: boolean }) {
  const { t } = useTranslation();
  const iconSize = touch ? 18 : 15;
  const option = (value: Mode, label: string, glyph: ReactNode) => ({
    value,
    testId: `${value}-toggle`,
    ariaLabel: touch ? label : undefined,
    title: touch ? label : undefined,
    label: (
      <>
        {glyph}
        {!touch && <span className="max-sm:sr-only">{label}</span>}
      </>
    ),
  });
  return (
    <SegmentedControl<Mode>
      ariaLabel={t('book.design.modeLabel')}
      value={design ? 'design' : 'read'}
      onValueChange={(next) => onChange(next === 'design')}
      size={touch ? 'icon' : 'roomy'}
      pill={touch}
      arrowKeys={false}
      options={[
        option('read', t('book.design.read'), <Eye aria-hidden="true" width={iconSize} height={iconSize} />),
        option('design', t('book.design.toggle'), <PencilRuler aria-hidden="true" width={iconSize} height={iconSize} />),
      ]}
    />
  );
}

const DESK_ICON_BUTTON = `grid size-8 place-items-center rounded-full border-0 p-0 text-[var(--book-ink)] disabled:opacity-40 ${FOCUS}`;
const DESK_RING = '0 0 0 1px var(--book-rule-strong)';

/** Undo and redo while designing: the header's 32 px icon buttons, or the phone bar's 40 px circles that go flat when there is nothing to do. */
export function UndoRedoButtons({ history, touch = false }: { history: BookHistoryApi; touch?: boolean }) {
  const { t } = useTranslation();
  const button = (testId: string, label: string, title: string, enabled: boolean, onClick: () => void, Icon: typeof Undo2) => (
    <button
      type="button"
      aria-label={label}
      title={title}
      data-testid={testId}
      disabled={!enabled}
      onClick={onClick}
      className={touch ? `${PHONE_CIRCLE} ${FOCUS}` : DESK_ICON_BUTTON}
      style={
        touch
          ? enabled
            ? { background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: DESK_RING }
            : { color: 'var(--book-pencil)' }
          : { boxShadow: DESK_RING }
      }
    >
      <Icon aria-hidden="true" width={touch ? 18 : 17} height={touch ? 18 : 17} />
    </button>
  );
  return (
    <span className={touch ? 'inline-flex gap-1' : 'inline-flex gap-1.5'}>
      {button('design-undo', t('book.design.undo'), t('book.design.undoTitle'), history.canUndo, history.undo, Undo2)}
      {button('design-redo', t('book.design.redo'), t('book.design.redoTitle'), history.canRedo, history.redo, Redo2)}
    </span>
  );
}
