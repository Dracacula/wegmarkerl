import type { CSSProperties, ReactNode } from 'react';
import { ArrowDownToLine, ArrowUpToLine, Copy, FileInput, ImageUp, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESIGN } from '../config/design';
import { BOOK_SCALE_VAR } from '../config/shell';
import type { JournalElement } from '../domain/chapterTypes';

export interface ItemActions {
  forward(): void;
  backward(): void;
  /** Absent for a map or stamp: the chapter keeps one of each, so a copy would be dropped on save. */
  duplicate?(): void;
  /** Absent where the document has only one page to be on. */
  moveToPage?(): void;
  /** Photos only: pick another photo for the same frame. */
  replacePhoto?(): void;
  remove(): void;
  setOption(field: string, id: string): void;
}

function TagSeparator() {
  return <span aria-hidden="true" data-testid="item-tag-separator" className="mx-[3px] h-5 w-px shrink-0" style={{ background: 'var(--book-rule-strong)' }} />;
}

function TagButton({ label, danger, pressed, testId, onClick, children }: { label: string; danger?: boolean; pressed?: boolean; testId?: string; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-[30px] w-8 shrink-0 place-items-center rounded-md border-0 bg-transparent p-0 outline-offset-1 hover:bg-[var(--book-brass-soft)] focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] pointer-coarse:size-11"
      style={{ color: danger ? 'var(--book-danger-ink)' : 'var(--book-ink-2)' }}
    >
      {children}
    </button>
  );
}

/** A paper tag hung above the item, below it when the item starts in the top third of the page. Icons only: the action names are aria-labels and tooltips. */
export function ItemTag({ element, actions }: { element: JournalElement; actions: ItemActions }) {
  const { t } = useTranslation();
  const { tag } = DESIGN;
  const flip = element.y < tag.flipBelowPct;
  const centre = Math.min(100 - tag.edgeMarginPct, Math.max(tag.edgeMarginPct, element.x + element.w / 2));
  const place: CSSProperties = flip
    ? { top: `min(calc(${element.y + element.h}% + ${tag.gapPx}px), calc(100% - ${tag.heightPx}px / var(${BOOK_SCALE_VAR}, 1)))` }
    : { bottom: `calc(${100 - element.y}% + ${tag.gapPx + DESIGN.knob.gapPx + DESIGN.knob.sizePx}px)` };
  const tail: CSSProperties = flip
    ? { bottom: '100%' }
    : { top: '100%' };
  return (
    <div
      role="toolbar"
      aria-label={`${t('book.design.tag')}: ${t(`book.design.type.${element.type}`)}`}
      data-testid="item-tag"
      data-placement={flip ? 'below' : 'above'}
      data-design-ui="true"
      className="absolute flex flex-wrap items-center gap-0.5 rounded-[5px] pl-[9px] pr-[5px] pointer-coarse:min-h-11 pointer-coarse:gap-0 [[data-carrying=true]_&]:invisible"
      style={{
        left: `${centre}%`,
        minHeight: tag.heightPx,
        width: 'max-content',
        maxWidth: `calc(100% * var(${BOOK_SCALE_VAR}, 1))`,
        transform: `translateX(-${centre}%) scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
        transformOrigin: flip ? 'top center' : 'bottom center',
        background: 'var(--book-grain), var(--book-pop)',
        boxShadow: 'var(--book-shadow-pop)',
        color: 'var(--book-ink)',
        pointerEvents: 'auto',
        touchAction: 'manipulation',
        ...place,
      }}
    >
      <span aria-hidden="true" className="mr-2 size-2.5 shrink-0 rounded-full" style={{ background: 'var(--book-desk)', boxShadow: '0 0 0 2px var(--book-brass), inset 0 1px 1px rgb(0 0 0/.4)' }} />
      {element.type === 'photo' && actions.replacePhoto && (
        <TagButton label={t('book.design.replacePhoto')} testId="item-replace-photo" onClick={actions.replacePhoto}>
          <ImageUp aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      <TagSeparator />
      <TagButton label={t('book.design.forward')} onClick={actions.forward}>
        <ArrowUpToLine aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.backward')} onClick={actions.backward}>
        <ArrowDownToLine aria-hidden="true" width={16} height={16} />
      </TagButton>
      {actions.duplicate && (
        <TagButton label={t('book.design.duplicate')} onClick={actions.duplicate}>
          <Copy aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      {actions.moveToPage && (
        <>
          <TagSeparator />
          <TagButton label={t('book.design.moveToPage')} onClick={actions.moveToPage}>
            <FileInput aria-hidden="true" width={16} height={16} />
          </TagButton>
        </>
      )}
      <TagSeparator />
      <TagButton label={t('book.design.delete')} danger onClick={actions.remove}>
        <Trash2 aria-hidden="true" width={16} height={16} />
      </TagButton>
      <span aria-hidden="true" className="absolute -ml-[0.75px] w-[1.5px]" style={{ left: `${centre}%`, height: tag.gapPx, background: 'var(--book-thread)', ...tail }} />
    </div>
  );
}
