import { useRef, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogContent, DialogRoot, DialogTitle } from '@/components/ui';
import { FILL_CARD, FILL_MODE_OPTIONS, FILL_RULES } from '../config/fillModes';
import { FOCUS } from '../config/shell';
import { findLayout } from '../domain/catalog';
import type { FillMode } from '../domain/chapterTypes';
import { LayoutThumbnail } from './LayoutPicker';

interface Props {
  open: boolean;
  chapterTitle: string;
  mode: FillMode;
  counts: { auto: number; user: number };
  /** Where focus goes when the card closes; the default is the control that opened it. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  onSelect(mode: FillMode): void;
  onClose(): void;
}

export function FillModeCard({ open, chapterTitle, mode, counts, returnFocusTo, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const group = useRef<HTMLDivElement>(null);

  const move = (event: KeyboardEvent, from: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = FILL_MODE_OPTIONS[(from + step + FILL_MODE_OPTIONS.length) % FILL_MODE_OPTIONS.length];
    onSelect(next.id);
    group.current?.querySelector<HTMLElement>(`[data-testid="fill-mode-${next.id}"]`)?.focus();
  };

  return (
    <DialogRoot open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-testid="fill-mode-card"
        widthClass={FILL_CARD.widthClass}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo?.current;
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
        className="p-5 pt-7 sm:p-7 sm:pt-8"
        style={{ background: 'var(--book-grain), var(--book-paper)', color: 'var(--book-ink)' }}
      >
        <span aria-hidden="true" data-testid="fill-mode-band" className="absolute inset-x-0 top-0 h-2" style={{ background: 'var(--book-weave), var(--book-linen)' }} />
        <span className="font-numeric text-[13px] font-semibold tracking-[0.05em] text-[var(--book-brass-ink)]">{t('book.fill.eyebrow', { title: chapterTitle })}</span>
        <DialogTitle className="mb-4 mt-0.5 whitespace-normal text-[26px] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--book-ink)]" style={{ fontFamily: 'var(--font-serif)' }}>
          {t('book.fill.title')}
        </DialogTitle>

        <div ref={group} role="radiogroup" aria-label={t('book.fill.label')} className="grid gap-3 sm:grid-cols-3">
          {FILL_MODE_OPTIONS.map((option, index) => {
            const on = option.id === mode;
            const layout = findLayout(option.diagram.layoutId);
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                data-testid={`fill-mode-${option.id}`}
                onClick={() => onSelect(option.id)}
                onKeyDown={(event) => move(event, index)}
                className={`relative flex flex-col items-stretch justify-start rounded-xl border-0 p-3.5 pb-4 text-left ${FOCUS}`}
                style={{
                  background: on ? 'var(--book-green-soft)' : 'var(--book-pop)',
                  boxShadow: on ? 'inset 0 0 0 2px var(--book-green)' : 'inset 0 0 0 1px var(--book-rule-strong)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="absolute right-3.5 top-3.5 size-[18px] rounded-full"
                  style={{ boxShadow: on ? 'inset 0 0 0 5.5px var(--book-green)' : 'inset 0 0 0 1.5px var(--book-ink-3)' }}
                />
                <span className="mb-3 flex items-end gap-2" style={{ height: FILL_CARD.diagram.h + 6 }}>
                  {layout && <LayoutThumbnail layout={layout} width={FILL_CARD.diagram.w} height={FILL_CARD.diagram.h} outlined={option.diagram.outlined} />}
                  <span className="text-[11.5px] leading-[1.3] text-[var(--book-ink-3)]">{t(`book.fill.modes.${option.id}.who`)}</span>
                </span>
                <b className="flex items-center gap-[7px] text-[17px] font-semibold" style={{ fontFamily: 'var(--font-serif)' }}>
                  <Icon aria-hidden="true" width={18} height={18} className="text-[var(--book-green-ink)]" />
                  {t(`book.fill.modes.${option.id}.name`)}
                </b>
                <span className="my-1 block text-[13px] font-semibold">{t(`book.fill.modes.${option.id}.line`)}</span>
                <span className="block text-[13px] leading-[1.45] text-[var(--book-ink-2)]">{t(`book.fill.modes.${option.id}.body`)}</span>
              </button>
            );
          })}
        </div>

        <ul className="m-0 mt-4 grid list-none gap-1.5 p-0 text-[13px] text-[var(--book-ink-2)]">
          {FILL_RULES.map(({ id, icon: Icon }) => (
            <li key={id} className="flex items-center gap-2">
              <Icon aria-hidden="true" width={15} height={15} className="shrink-0 text-[var(--book-ink-3)]" />
              {t(`book.fill.rules.${id}`)}
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-[13px] text-[var(--book-ink-3)]">
          <span className="min-w-0 flex-1">
            <span data-testid="fill-mode-footer">
              {t('book.fill.affects', { count: counts.auto })} {t('book.fill.kept', { count: counts.user })}
            </span>
          </span>
          <Button variant="primary" data-testid="fill-mode-done" onClick={onClose}>
            {t('book.fill.done')}
          </Button>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
