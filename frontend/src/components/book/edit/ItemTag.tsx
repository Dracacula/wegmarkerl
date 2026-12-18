import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRightLeft, ImageUp, Palette, BringToFront, Copy, SendToBack, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DESIGN } from '../config/design';
import { currentChoice, optionGroups } from '../config/itemOptions';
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

function StylePopover({ element, actions, below }: { element: JournalElement; actions: ItemActions; below: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('book.design.styleTitle')}
      data-testid="item-style-popover"
      data-design-ui="true"
      className="absolute left-1/2 z-10 flex w-max max-w-[min(300px,90vw)] -translate-x-1/2 flex-col gap-2 rounded-[5px] p-2.5"
      style={{
        [below ? 'top' : 'bottom']: `calc(100% + ${DESIGN.tag.gapPx / 2}px)`,
        background: 'var(--book-grain), var(--book-pop)',
        boxShadow: 'var(--book-shadow-pop)',
      }}
    >
      {optionGroups(element).map((g) => (
        <div key={g.field} role="group" aria-label={t(g.titleKey)} className="flex min-w-0 flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--book-ink-3)]" style={{ fontFamily: 'var(--font-sans)' }}>
            {t(g.titleKey)}
          </span>
          <div className="flex flex-wrap gap-1">
            {g.choices.map((choice) => {
              const on = currentChoice(element, g) === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  data-testid={`option-${g.field}-${choice.id}`}
                  aria-pressed={on}
                  onClick={() => actions.setOption(g.field, choice.id)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-md border-0 px-2 py-1 text-left text-xs font-semibold outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]"
                  style={{
                    fontFamily: 'var(--font-sans)',
                    color: 'var(--book-ink)',
                    background: on ? 'var(--book-brass-soft)' : 'transparent',
                    boxShadow: on ? 'inset 0 -2px 0 var(--book-brass)' : '0 0 0 1px var(--book-rule-strong)',
                  }}
                >
                  {choice.swatch && <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: choice.swatch, boxShadow: '0 0 0 1px var(--book-rule-strong)' }} />}
                  <span className="min-w-0 break-words">{t(choice.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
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
  const [styleOpen, setStyleOpen] = useState(false);
  const hasStyle = optionGroups(element).length > 0;
  const flip = element.y < tag.flipBelowPct;
  const centre = Math.min(100 - tag.edgeMarginPct, Math.max(tag.edgeMarginPct, element.x + element.w / 2));
  const place: CSSProperties = flip
    ? { top: `calc(${element.y + element.h}% + ${tag.gapPx}px)` }
    : { bottom: `calc(${100 - element.y}% + ${tag.gapPx + DESIGN.knob.gapPx + DESIGN.knob.sizePx}px)` };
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
      {hasStyle && (
        <TagButton label={t('book.design.styleButton')} testId="item-style" pressed={styleOpen} onClick={() => setStyleOpen((open) => !open)}>
          <Palette aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      {element.type === 'photo' && actions.replacePhoto && (
        <TagButton label={t('book.design.replacePhoto')} testId="item-replace-photo" onClick={actions.replacePhoto}>
          <ImageUp aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      <TagButton label={t('book.design.forward')} onClick={actions.forward}>
        <BringToFront aria-hidden="true" width={16} height={16} />
      </TagButton>
      <TagButton label={t('book.design.backward')} onClick={actions.backward}>
        <SendToBack aria-hidden="true" width={16} height={16} />
      </TagButton>
      {actions.duplicate && (
        <TagButton label={t('book.design.duplicate')} onClick={actions.duplicate}>
          <Copy aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      {actions.moveToPage && (
        <TagButton label={t('book.design.moveToPage')} onClick={actions.moveToPage}>
          <ArrowRightLeft aria-hidden="true" width={16} height={16} />
        </TagButton>
      )}
      <TagButton label={t('book.design.delete')} danger onClick={actions.remove}>
        <Trash2 aria-hidden="true" width={16} height={16} />
      </TagButton>
      {hasStyle && styleOpen && <StylePopover element={element} actions={actions} below={flip} />}
      <span aria-hidden="true" className="absolute left-1/2 -ml-[0.75px] w-[1.5px]" style={{ height: tag.gapPx, background: 'var(--book-thread)', ...tail }} />
    </div>
  );
}
