import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Trash2 } from 'lucide-react';
import { useBackLayer } from '@/lib/backLayers';
import { SUBTLE } from '../sharingStyles';

interface Props {
  links: number;
  busy: boolean;
  failed: boolean;
  onKeep(): void;
  onDelete(): void;
  className: string;
  /** Draws its own outline; off where its surroundings already are a card. */
  framed?: boolean;
  styles: { keep: CSSProperties; delete: CSSProperties };
}

export function DeleteArchivedConfirm({ links, busy, failed, onKeep, onDelete, className, styles, framed = true }: Props) {
  const { t } = useTranslation();
  useBackLayer();
  const titleId = useId();
  const textId = useId();
  const keep = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onKeep);
  cancel.current = busy ? () => {} : onKeep;

  useEffect(() => keep.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    // Window capture runs before the popover's document listener, so Escape closes only this question.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      className={`text-[13px] text-[var(--book-ink-2)] ${framed ? 'rounded-[10px] p-3' : ''}`}
      style={framed ? { boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' } : undefined}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <b id={titleId} className="block font-semibold">
        {t('book.archive.confirmTitle')}
      </b>
      <span id={textId} className={`block ${SUBTLE}`}>
        {`${t('book.archive.confirmGone')} ${links > 0 ? t('book.archive.linksStop', { count: links }) : t('book.archive.noLinks')}`}
      </span>
      {failed && (
        <p role="alert" className="mt-1.5 text-[var(--book-danger-ink)]">
          {t('book.archive.deleteFailed')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button ref={keep} type="button" className={className} style={styles.keep} disabled={busy} onClick={onKeep}>
          {t('book.archive.keep')}
        </button>
        <button type="button" className={className} style={styles.delete} disabled={busy} aria-busy={busy} onClick={onDelete}>
          {busy ? <Loader2 aria-hidden="true" width={14} height={14} className="animate-spin motion-reduce:animate-none" /> : <Trash2 aria-hidden="true" width={14} height={14} />}
          {t('book.archive.confirm')}
        </button>
      </div>
    </div>
  );
}
