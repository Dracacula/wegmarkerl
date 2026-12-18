import type { CSSProperties, ReactNode } from 'react';
import { ArrowRightLeft, BringToFront, Copy, SendToBack, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESIGN } from '../config/design';
import type { JournalElement } from '../domain/chapterTypes';

export interface ItemActions {
  forward(): void;
  backward(): void;
  duplicate(): void;
  moveToPage(): void;
  remove(): void;
}

function TagButton({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-[30px] w-8 shrink-0 place-items-center rounded-md border-0 bg-transparent p-0 outline-offset-1 hover:bg-[var(--book-brass-soft)] focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] max-sm:h-9 max-sm:w-[38px]"
      style={{ color: danger ? 'var(--book-danger-ink)' : 'var(--book-ink-2)' }}
    >
      {children}
    </button>
  );
}

/** A paper tag hung above the item (below it when the item sits at the top edge). */
export function ItemTag({ element, actions }: { element: JournalElement; actions: ItemActions }) {
  const { t } = useTranslation();
  const { tag } = DESIGN;
  const flip = element.y < tag.flipBelowPct;
  const centre = Math.min(100 - tag.edgeMarginPct, Math.max(tag.edgeMarginPct, element.x + element.w / 2));
  const place: CSSProperties = flip
    ? { top: `calc(${element.y + element.h}% + ${tag.gapPx + DESIGN.knob.gapPx + DESIGN.knob.sizePx}px)` }
    : { bottom: `calc(${100 - element.y}% + ${tag.gapPx}px)` };
  const tail: CSSProperties = flip
    ? { bottom: '100%' }
    : { top: '100%' };
  return (
    <div
      role="toolbar"
      aria-label={t('book.design.tag')}
      data-testid="item-tag"
      data-design-ui="true"
      className="absolute flex max-w-[92%] items-center gap-0.5 rounded-[5px] pl-[9px] pr-[5px] [[data-carrying=true]_&]:invisible"
      style={{
        left: `${centre}%`,
        height: tag.heightPx,
        transform: 'translateX(-50%)',
        background: 'var(--book-grain), var(--book-pop)',
        boxShadow: 'var(--book-shadow-pop)',
        color: 'var(--book-ink)',
        pointerEvents: 'auto',
        touchAction: 'manipulation',
        ...place,
      }}
    >
      <span aria-hidden="true" className="mr-2 size-2.5 shrink-0 rounded-full" style={{ background: 'var(--book-desk)', boxShadow: '0 0 0 2px var(--book-brass), inset 0 1px 1px rgb(0 0 0/.4)' }} />
      <b className="mr-1 min-w-0 truncate border-r border-[var(--book-rule-strong)] pr-2 text-[12.5px] font-semibold" style={{ fontFamily: 'var(--font-sans)' }}>
        {t(`book.design.type.${element.type}`)}
      </b>
      <TagButton label={t('book.design.forward')} onClick={actions.forward}>
        <BringToFront aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.backward')} onClick={actions.backward}>
        <SendToBack aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.duplicate')} onClick={actions.duplicate}>
        <Copy aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.moveToPage')} onClick={actions.moveToPage}>
        <ArrowRightLeft aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.delete')} danger onClick={actions.remove}>
        <Trash2 aria-hidden="true" width={16} height={16} />
      </TagButton>
      <span aria-hidden="true" className="absolute left-1/2 -ml-[0.75px] w-[1.5px]" style={{ height: tag.gapPx, background: 'var(--book-thread)', ...tail }} />
    </div>
  );
}
