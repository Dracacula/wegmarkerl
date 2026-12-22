import { RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { MARKER_ROTATE_STEP_DEG, MARKER_TINT, STICKY_PAPER } from '../config/markerKinds';
import { MAX_TAB_TEXT_CHARS, type JournalMarker } from '../domain/bookMarkers';
import { MARKER_CATALOG, TAB_COLOURS } from '../domain/catalog';
import { TRAY } from '../config/tray';
import { STICKY_DESIGNS } from '../config/stickyDesigns';
import { StickyDesignPicture } from '../render/StickyPaper';
import { ActionControl, CONTROL_RING, ControlGroup, OptionRow, PictureTile, SwatchControl, SwitchOption, TRAY_SANS } from './TrayControls';
import type { TrayPanelContext } from './TrayFrame';
import type { BookEdits } from './useBookEdits';

interface Props extends TrayPanelContext {
  marker: JournalMarker;
  edits: BookEdits;
}

const { minRotation, maxRotation } = MARKER_CATALOG.sticky;
const ICON = { width: 15, height: 15, 'aria-hidden': true } as const;

/** A selected marker in the toolbox: its colour or paper, rotation, label, and delete. Each pick is one undo step; the label is typed. */
export function MarkerOptions({ marker, edits, touch, wrap }: Props) {
  const { t } = useTranslation();
  const { set, remove, setText } = edits.markers;
  const layout = `flex gap-1.5 ${wrap ? 'flex-wrap' : ''}`;
  const rotation = marker.rotation ?? 0;
  const spin = (dir: 1 | -1) => set(marker.id, { rotation: Math.min(maxRotation, Math.max(minRotation, rotation + dir * MARKER_ROTATE_STEP_DEG)) });

  const swatches =
    marker.kind === 'sticky' ? (
      <ControlGroup title={t('book.markers.options.tint')} wrap={wrap} className={layout}>
        {MARKER_CATALOG.stickyTints.map((id) => (
          <SwatchControl key={id} color={STICKY_PAPER[id]} testId={`marker-tint-${id}`} label={t(`book.markers.options.tints.${id}`)} on={(marker.tint ?? MARKER_CATALOG.stickyTints[0]) === id} tint={MARKER_TINT} touch={touch} onPick={() => marker.tint !== id && set(marker.id, { tint: id })} />
        ))}
      </ControlGroup>
    ) : (
      <ControlGroup title={t('book.markers.options.colour')} wrap={wrap} className={layout}>
        {TAB_COLOURS.map((id) => (
          <SwatchControl key={id} color={CHAPTER_COLOUR_TOKENS[id]} testId={`marker-colour-${id}`} label={t(`book.tabs.toolbox.colours.${id}`)} on={marker.colour === id} tint={MARKER_TINT} touch={touch} onPick={() => marker.colour !== id && set(marker.id, { colour: id })} />
        ))}
      </ControlGroup>
    );

  const design = marker.design ?? MARKER_CATALOG.stickyDesigns[0];
  const paper = STICKY_PAPER[marker.tint ?? MARKER_CATALOG.stickyTints[0]];
  const body = (
    <>
      {marker.kind === 'sticky' && (
        <ControlGroup title={t('book.markers.options.design')} wrap={wrap} className={`flex gap-2 ${wrap ? 'flex-wrap' : ''}`}>
          {STICKY_DESIGNS.map(({ id, labelKey }) => (
            <PictureTile key={id} testId={`marker-design-${id}`} label={t(labelKey)} on={design === id} tint={MARKER_TINT} touch={touch} picture={<StickyDesignPicture design={id} paper={paper} ink="var(--book-sticky-ink)" />} onPick={() => design !== id && set(marker.id, { design: id })} />
          ))}
        </ControlGroup>
      )}
      {swatches}
      {marker.kind === 'sticky' && (
        <ControlGroup title={t('book.markers.options.header')} wrap={wrap} className={layout}>
          <SwitchOption testId="marker-header" label={t('book.markers.options.header')} on={marker.header === true} touch={touch} onChange={(header) => set(marker.id, { header })} />
        </ControlGroup>
      )}
      {marker.kind === 'sticky' && (
        <ControlGroup title={t('book.markers.options.rotate')} wrap={wrap} className={layout}>
          <ActionControl testId="marker-rotate-left" label={t('book.markers.options.rotateLeft')} touch={touch} disabled={rotation <= minRotation} onPick={() => spin(-1)}>
            <RotateCcw {...ICON} />
          </ActionControl>
          <ActionControl testId="marker-rotate-right" label={t('book.markers.options.rotateRight')} touch={touch} disabled={rotation >= maxRotation} onPick={() => spin(1)}>
            <RotateCw {...ICON} />
          </ActionControl>
        </ControlGroup>
      )}
      {marker.kind === 'tab' && (
        <ControlGroup title={t('book.markers.options.label')} wrap={wrap} className="flex">
          <input
            data-testid="marker-label"
            aria-label={t('book.markers.options.labelField')}
            type="text"
            value={marker.text ?? ''}
            maxLength={MAX_TAB_TEXT_CHARS}
            onFocus={edits.field.onBegin}
            onChange={(event) => setText(marker.id, event.target.value)}
            onBlur={edits.field.onCommit}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') event.currentTarget.blur();
              else if (event.key === 'Escape') {
                edits.field.onCancel();
                event.currentTarget.blur();
              }
            }}
            className="rounded-md border-0 px-2 py-1 text-xs outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]"
            style={{ fontFamily: TRAY_SANS, width: 160, minHeight: touch ? TRAY.option.touchPx : undefined, color: 'var(--book-ink)', background: 'var(--book-pop)', boxShadow: CONTROL_RING }}
          />
        </ControlGroup>
      )}
      <ControlGroup title="" wrap={wrap} className={layout}>
        <ActionControl testId="marker-delete" label={t('book.markers.options.delete')} touch={touch} onPick={() => remove(marker.id)}>
          <Trash2 {...ICON} />
          {t('book.markers.options.delete')}
        </ActionControl>
      </ControlGroup>
    </>
  );
  return !touch && !wrap ? <OptionRow>{body}</OptionRow> : body;
}
