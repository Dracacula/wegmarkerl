import { useState, type CSSProperties } from 'react';
import { ChevronLeft, LayoutGrid, Plus, StickyNote, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import { ADD_PAGE_BUTTON, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, PAGE_RAIL } from '../config/shell';
import { LAYOUTS } from '../domain/catalog';
import { LayoutThumbnail } from './LayoutPicker';

export type AddPlacement = 'spine' | 'foreEdge' | 'sheet';

export interface RestorableDay {
  dayId: string;
  label: string;
  after: string | null;
}

interface Props {
  placement: AddPlacement;
  after: { id: string; number: number | null };
  restorable: readonly RestorableDay[];
  onAdd(afterPageId: string, layoutId?: string): void;
  onRestore(dayKey: string): void;
}

const ROW = `flex w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm font-medium text-[var(--book-ink)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`;

const onBook = (centre: { left: string; top: string }): CSSProperties => ({
  position: 'absolute',
  left: centre.left,
  top: centre.top,
  transform: `translate(-50%, -50%) scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
});

const PLACEMENT_STYLE: Record<AddPlacement, CSSProperties | undefined> = {
  spine: onBook(ADD_PAGE_BUTTON.spine),
  foreEdge: onBook(ADD_PAGE_BUTTON.foreEdge),
  sheet: undefined,
};

const LABEL: Record<AddPlacement, string> = { spine: 'book.pages.add.spine', foreEdge: 'book.pages.add.foreEdge', sheet: 'book.strip.add' };

const sheetTrigger = (label: string, caption: string, open: boolean) => (
  <button
    type="button"
    data-testid="add-page-sheet"
    aria-label={label}
    title={label}
    className={`flex shrink-0 flex-col items-center gap-1 border-0 bg-transparent p-0 text-[11px] font-medium text-[var(--book-ink-3)] ${FOCUS}`}
  >
    <span
      className="grid place-items-center rounded-[3px] text-[var(--book-brass-ink)]"
      style={{ width: PAGE_RAIL.boxW, height: PAGE_RAIL.boxH, border: `1.5px dashed ${open ? 'var(--book-brass)' : 'var(--book-pencil)'}` }}
    >
      <Plus aria-hidden="true" width={18} height={18} />
    </span>
    <span aria-hidden="true">{caption}</span>
  </button>
);

const bookTrigger = (placement: 'spine' | 'foreEdge', label: string, open: boolean) => (
  <button
    type="button"
    data-testid={placement === 'spine' ? 'add-page-spine' : 'add-page-fore-edge'}
    data-no-book-swipe="true"
    aria-label={label}
    title={label}
    className={`relative grid shrink-0 ${ADD_PAGE_BUTTON.hit[placement]} place-items-center rounded-full p-0 ${ADD_PAGE_BUTTON.rest} ${open ? ADD_PAGE_BUTTON.active : ADD_PAGE_BUTTON.hover} before:absolute before:left-1/2 before:top-1/2 before:size-[var(--add-hit)] before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] ${FOCUS}`}
    style={{
      ...PLACEMENT_STYLE[placement],
      zIndex: BOOK_LAYERS.flags,
      width: ADD_PAGE_BUTTON.size,
      height: ADD_PAGE_BUTTON.size,
    } as CSSProperties}
  >
    <Plus aria-hidden="true" width={ADD_PAGE_BUTTON.iconSize} height={ADD_PAGE_BUTTON.iconSize} />
  </button>
);

function LayoutChoices({ onBack, onPick }: { onBack(): void; onPick(layoutId: string): void }) {
  const { t } = useTranslation();
  return (
    <>
      <button type="button" data-testid="add-page-back" onClick={onBack} className={`${ROW} text-[13px] text-[var(--book-ink-3)]`}>
        <ChevronLeft aria-hidden="true" width={16} height={16} />
        {t('book.pages.add.back')}
      </button>
      <div className="grid max-h-[46dvh] grid-cols-3 gap-1.5 overflow-y-auto p-1">
        {LAYOUTS.filter((layout) => !layout.internal).map((layout) => (
          <button
            key={layout.id}
            type="button"
            data-testid={`add-page-layout-${layout.id}`}
            onClick={() => onPick(layout.id)}
            className={`flex flex-col items-center gap-1 rounded-lg border-0 bg-transparent px-1 pb-1.5 pt-2 hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
          >
            <LayoutThumbnail layout={layout} />
            <span className="line-clamp-2 break-words text-center text-[11px] leading-[1.2] text-[var(--book-ink-2)] [overflow-wrap:anywhere]">{t(`book.layouts.${layout.name}`)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

interface AddChoicesProps {
  page: number | null;
  restorable: readonly RestorableDay[];
  onLayouts(): void;
  onBlank(): void;
  onRestore(dayKey: string): void;
}

function AddChoices({ page, restorable, onLayouts, onBlank, onRestore }: AddChoicesProps) {
  const { t } = useTranslation();
  return (
    <>
      <h5 className="m-0 px-2.5 pb-1 pt-1.5 text-xs font-semibold text-[var(--book-ink-3)]">{t('book.pages.add.after', { page: page ?? '' })}</h5>
      <button type="button" data-testid="add-page-layout" onClick={onLayouts} className={ROW}>
        <LayoutGrid aria-hidden="true" width={17} height={17} className="shrink-0" />
        {t('book.pages.add.layout')}
      </button>
      <button type="button" data-testid="add-page-blank" onClick={onBlank} className={ROW}>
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
              onClick={() => onRestore(day.dayId)}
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
  );
}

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
      side={placement === 'sheet' ? 'top' : 'bottom'}
      padding="menu"
      className="w-[264px]"
      trigger={
        placement === 'sheet' ? sheetTrigger(label, t('book.sheet.add'), open) : bookTrigger(placement, label, open)
      }
    >
      <div data-no-book-swipe="true" onPointerDown={(event) => event.stopPropagation()}>
        {layouts ? (
          <LayoutChoices onBack={() => setLayouts(false)} onPick={add} />
        ) : (
          <AddChoices
            page={after.number}
            restorable={restorable}
            onLayouts={() => setLayouts(true)}
            onBlank={() => add()}
            onRestore={(dayId) => {
              close();
              onRestore(dayId);
            }}
          />
        )}
      </div>
    </Popover>
  );
}
