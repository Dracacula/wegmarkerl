import { useTranslation } from 'react-i18next';
import { TRAY } from '../config/tray';
import { LAYOUTS, type JournalLayout } from '../domain/catalog';
import { TrayTile } from './TrayTile';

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
  touchAction: 'pan-x' | 'pan-y';
  onApply(layoutId: string): void;
}

/** Every layout a page can take, as a thumbnail of its slots. */
export function LayoutPicker({ currentLayoutId, suggested, disabled, touchAction, onApply }: Props) {
  const { t } = useTranslation();
  const shown = LAYOUTS.filter((layout) => !layout.internal);
  const ordered = [...shown.filter((layout) => layout.id === currentLayoutId), ...shown.filter((layout) => layout.id !== currentLayoutId)];
  return (
    <>
      {ordered.map((layout) => (
        <TrayTile
          key={layout.id}
          testId={`layout-${layout.id}`}
          label={t(`book.layouts.${layout.name}`)}
          icon={<LayoutThumbnail layout={layout} width={TRAY.layout.thumb.w} height={TRAY.layout.thumb.h} />}
          pressed={layout.id === currentLayoutId}
          badge={suggested.includes(layout.id) ? t('book.tray.suggested') : undefined}
          disabled={disabled}
          touchAction={touchAction}
          onPick={() => onApply(layout.id)}
        />
      ))}
    </>
  );
}
