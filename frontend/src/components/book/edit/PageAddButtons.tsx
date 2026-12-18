import { useState, type CSSProperties } from 'react';
import { ChevronLeft, LayoutGrid, Plus, StickyNote, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import { ADD_PAGE_BUTTON } from '../config/shell';
import { LAYOUTS } from '../domain/catalog';
import { LayoutThumbnail } from './LayoutPicker';

export type AddPlacement = 'spine' | 'foreEdge' | 'strip';

export interface RestorableDay {
  dayId: string;
  label: string;
  /** What the restored page will sit behind. */
  after: string | null;
}

interface Props {
  placement: AddPlacement;
  /** The page the new page goes behind. */
  after: { id: string; number: number | null };
  restorable: readonly RestorableDay[];
  onAdd(afterPageId: string, layoutId?: string): void;
  onRestore(dayKey: string): void;
}

const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
const ROW = `flex w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm font-medium text-[var(--book-ink)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`;

const PLACEMENT_STYLE: Record<AddPlacement, CSSProperties | undefined> = {
  spine: { position: 'absolute', left: ADD_PAGE_BUTTON.spine.left, top: ADD_PAGE_BUTTON.spine.top },
  foreEdge: { position: 'absolute', left: ADD_PAGE_BUTTON.foreEdge.left, top: ADD_PAGE_BUTTON.foreEdge.top },
  strip: undefined,
};

const LABEL: Record<AddPlacement, string> = { spine: 'book.pages.add.spine', foreEdge: 'book.pages.add.foreEdge', strip: 'book.strip.add' };

/** Brass "+" on the spine, the fore-edge or the phone strip. It opens the add menu for the page it sits behind. */
export function PageAddButton({ placement, after, restorable, onAdd, onRestore }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [layouts, setLayouts] = useState(false);
  const label = t(LABEL[placement], { page: after.number ?? '' });

  const close = () => {
    setOpen(false);
    setLayouts(false);
  };
  const add = (layoutId?: string) => {
    close();
    onAdd(after.id, layoutId);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setLayouts(false);
      }}
      align="center"
      side={placement === 'strip' ? 'top' : 'bottom'}
      padding="menu"
      className="w-[264px]"
      trigger={
        <button
          type="button"
          data-testid={placement === 'spine' ? 'add-page-spine' : placement === 'foreEdge' ? 'add-page-fore-edge' : 'add-page-strip'}
          data-no-book-swipe="true"
          aria-label={label}
          title={label}
          className={`relative z-[5] grid shrink-0 place-items-center rounded-full border-0 p-0 before:absolute before:-inset-2 before:content-[''] ${FOCUS}`}
          style={{
            ...PLACEMENT_STYLE[placement],
            width: ADD_PAGE_BUTTON.size,
            height: ADD_PAGE_BUTTON.size,
            background: 'var(--book-pin)',
            color: 'var(--book-on-brass)',
            boxShadow: open ? `${ADD_PAGE_BUTTON.shadow}, 0 0 0 4px var(--book-brass-soft), 0 0 0 5px var(--book-brass)` : ADD_PAGE_BUTTON.shadow,
          }}
        >
          <Plus aria-hidden="true" width={16} height={16} />
        </button>
      }
    >
      <div data-no-book-swipe="true" onPointerDown={(event) => event.stopPropagation()}>
        {layouts ? (
          <>
            <button type="button" data-testid="add-page-back" onClick={() => setLayouts(false)} className={`${ROW} text-[13px] text-[var(--book-ink-3)]`}>
              <ChevronLeft aria-hidden="true" width={16} height={16} />
              {t('book.pages.add.back')}
            </button>
            <div className="grid max-h-[46dvh] grid-cols-3 gap-1.5 overflow-y-auto p-1">
              {LAYOUTS.filter((layout) => !layout.internal).map((layout) => (
                <button
                  key={layout.id}
                  type="button"
                  data-testid={`add-page-layout-${layout.id}`}
                  onClick={() => add(layout.id)}
                  className={`flex flex-col items-center gap-1 rounded-lg border-0 bg-transparent px-1 pb-1.5 pt-2 hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
                >
                  <LayoutThumbnail layout={layout} />
                  <span className="line-clamp-2 break-words text-center text-[11px] leading-[1.2] text-[var(--book-ink-2)] [overflow-wrap:anywhere]">{t(`book.layouts.${layout.name}`)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h5 className="m-0 px-2.5 pb-1 pt-1.5 text-xs font-semibold text-[var(--book-ink-3)]">{t('book.pages.add.after', { page: after.number ?? '' })}</h5>
            <button type="button" data-testid="add-page-layout" onClick={() => setLayouts(true)} className={ROW}>
              <LayoutGrid aria-hidden="true" width={17} height={17} className="shrink-0" />
              {t('book.pages.add.layout')}
            </button>
            <button type="button" data-testid="add-page-blank" onClick={() => add()} className={ROW}>
              <StickyNote aria-hidden="true" width={17} height={17} className="shrink-0" />
              {t('book.pages.add.blank')}
            </button>
            {restorable.length > 0 && (
              <>
                <hr className="mx-1 my-1.5 h-px border-0 bg-[var(--book-rule)]" />
                <h5 className="m-0 px-2.5 pb-1 pt-1.5 text-xs font-semibold text-[var(--book-ink-3)]">{t('book.pages.add.restore')}</h5>
                {restorable.map((day) => (
                  <button
                    key={day.dayId}
                    type="button"
                    data-testid={`restore-day-${day.dayId}`}
                    onClick={() => {
                      close();
                      onRestore(day.dayId);
                    }}
                    className={ROW}
                  >
                    <Undo2 aria-hidden="true" width={17} height={17} className="shrink-0" />
                    <span className="min-w-0 flex-1 break-words">
                      {day.label}
                      {day.after && <small className="block text-xs font-normal text-[var(--book-ink-3)]">{t('book.pages.add.restoreAfter', { title: day.after })}</small>}
                    </span>
                  </button>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </Popover>
  );
}
