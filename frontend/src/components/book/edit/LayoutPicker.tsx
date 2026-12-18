import { useTranslation } from 'react-i18next';
import { TRAY } from '../config/tray';
import { LAYOUTS, type JournalLayout } from '../domain/catalog';

const SLOT_FILL: Record<string, string> = {
  photo: 'color-mix(in oklab, var(--book-brass) 42%, var(--book-paper))',
  gallery: 'color-mix(in oklab, var(--book-brass) 42%, var(--book-paper))',
  'photo-strip': 'color-mix(in oklab, var(--book-brass) 42%, var(--book-paper))',
  map: 'color-mix(in oklab, var(--book-green) 38%, var(--book-paper))',
  note: 'repeating-linear-gradient(var(--book-ink-3) 0 1px, transparent 1px 4px)',
  quote: 'repeating-linear-gradient(var(--book-ink-3) 0 1px, transparent 1px 4px)',
  stops: 'radial-gradient(circle at 3px 50%, var(--book-green) 0 2px, transparent 2.5px) 0 0/100% 5px repeat-y',
  ticket: 'var(--book-kraft)',
  weather: 'var(--book-brass-soft)',
};

interface ThumbnailProps {
  layout: JournalLayout;
  width?: number;
  height?: number;
  /** Slots drawn as brass outlines instead of filled (the Assist card). */
  outlined?: boolean;
}

export function LayoutThumbnail({ layout, width = TRAY.layout.pageW, height = TRAY.layout.pageH, outlined = false }: ThumbnailProps) {
  return (
    <span
      aria-hidden="true"
      className="relative block rounded-[1.5px]"
      style={{ width, height, background: 'var(--book-paper)', boxShadow: '0 0 0 1px var(--book-rule-strong), 0 1px 2px rgb(40 30 10/.12)' }}
    >
      {layout.slots.map((slot) => (
        <i
          key={slot.id}
          className="absolute rounded-[1px]"
          style={{
            left: `${slot.x}%`,
            top: `${slot.y}%`,
            width: `${slot.w}%`,
            height: `${slot.h}%`,
            background: outlined ? 'var(--book-brass-soft)' : (SLOT_FILL[slot.accepts[0]] ?? 'var(--book-rule-strong)'),
            boxShadow: outlined ? 'inset 0 0 0 1px var(--book-brass)' : undefined,
            opacity: !outlined && (slot.accepts[0] === 'note' || slot.accepts[0] === 'quote') ? 0.5 : 1,
          }}
        />
      ))}
    </span>
  );
}

interface Props {
  currentLayoutId: string | null | undefined;
  suggested: readonly string[];
  /** The tray has no page to apply to (a cover or contents leaf is on screen). */
  disabled?: boolean;
  onApply(layoutId: string): void;
}

/** Every layout a page can take, as a thumbnail of its slots. */
export function LayoutPicker({ currentLayoutId, suggested, disabled, onApply }: Props) {
  const { t } = useTranslation();
  const shown = LAYOUTS.filter((layout) => !layout.internal);
  const ordered = [...shown.filter((layout) => layout.id === currentLayoutId), ...shown.filter((layout) => layout.id !== currentLayoutId)];
  return (
    <>
      {ordered.map((layout) => {
        const selected = layout.id === currentLayoutId;
        const isSuggested = suggested.includes(layout.id);
        return (
          <button
            key={layout.id}
            type="button"
            data-testid={`layout-${layout.id}`}
            title={t(`book.layouts.${layout.name}`)}
            data-suggested={isSuggested ? 'true' : undefined}
            aria-pressed={selected}
            aria-disabled={disabled || undefined}
            onClick={() => !disabled && onApply(layout.id)}
            className="relative flex flex-none flex-col items-center gap-[5px] rounded-lg border px-1 pb-1 pt-1.5 outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]"
            style={{
              width: TRAY.layout.w,
              fontFamily: 'var(--font-sans)',
              opacity: disabled ? 0.5 : 1,
              background: selected ? 'var(--book-brass-soft)' : 'transparent',
              borderColor: selected ? 'var(--book-brass)' : 'transparent',
            }}
          >
            <LayoutThumbnail layout={layout} />
            <span className="line-clamp-2 max-w-full break-words text-center text-[11px] leading-[1.2] text-[var(--book-ink-2)] [overflow-wrap:anywhere]" style={{ fontWeight: selected ? 600 : 500 }}>
              {t(`book.layouts.${layout.name}`)}
            </span>
            {isSuggested && (
              <span
                className="absolute right-0.5 top-0.5 rounded-full px-1.5 text-[9.5px] font-semibold leading-[15px]"
                style={{ background: 'var(--book-brass)', color: 'var(--book-on-brass)' }}
              >
                {t('book.tray.suggested')}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
